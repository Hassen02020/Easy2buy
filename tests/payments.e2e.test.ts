/**
 * Tests de bout en bout du modèle « avance de 20 % + solde à la livraison » — service de paiement sur une
 * VRAIE base PostgreSQL de test. Exécution : npm run test:payments:e2e
 *
 * GARDE-FOU : DATABASE_URL doit pointer vers localhost/127.0.0.1, sinon le fichier refuse de s'exécuter.
 * Il VIDE les tables de cette base. Données fictives uniquement. Aucun prestataire réel n'est appelé :
 * le simulateur signe des notifications avec un secret de test.
 *
 * Prérequis : base locale avec le schéma appliqué ; variables :
 *   DATABASE_URL=postgresql://postgres@127.0.0.1:5433/e2b_test
 *   PAYMENT_PROVIDERS_ENABLED=simulation PAYMENT_SIMULATION_SECRET=<16+ caractères> ADVANCE_MODEL_ENABLED=1
 */
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import postgres from "postgres";

const DB_URL = process.env.DATABASE_URL ?? "";
const host = (() => { try { return new URL(DB_URL).hostname; } catch { return ""; } })();
if (!["127.0.0.1", "localhost", "::1"].includes(host)) {
  throw new Error("REFUS : DATABASE_URL doit pointer vers une base LOCALE. Aucun test lancé.");
}
const SECRET = process.env.PAYMENT_SIMULATION_SECRET ?? "";
if (SECRET.length < 16) throw new Error("PAYMENT_SIMULATION_SECRET (16+ caractères) requis");

const sql = postgres(DB_URL, { max: 2, ssl: "require", onnotice: () => {} });

type Svc = typeof import("../src/lib/payments/service");
type Prov = typeof import("../src/lib/payments/providers");
type Money = typeof import("../src/lib/money");
type Status = typeof import("../src/lib/order-status");
let svc: Svc; let prov: Prov; let money: Money; let status: Status;
let productId = 0;
let staffAdmin = 0; let staffLivreur = 0;
let evSeq = 0;

before(async () => {
  svc = await import("../src/lib/payments/service");
  prov = await import("../src/lib/payments/providers");
  money = await import("../src/lib/money");
  status = await import("../src/lib/order-status");
  await sql`TRUNCATE refunds, payment_events, payment_transactions, order_items, workflow_events, audit_log, orders, customer_gifts, referrals, customer_profiles, auth_attempts, staff, products RESTART IDENTITY CASCADE`;
  const [a] = await sql`INSERT INTO staff (name,email,role,active) VALUES ('admin','a@t.tn','ADMIN',true) RETURNING id`;
  const [l] = await sql`INSERT INTO staff (name,email,role,active) VALUES ('livreur','l@t.tn','LIVREUR',true) RETURNING id`;
  staffAdmin = a.id; staffLivreur = l.id;
  const [p] = await sql`INSERT INTO products (slug,name,price,purchase_price,category,stock,active) VALUES ('pack','Pack test',59.90,25,'interieur',100,true) RETURNING id`;
  productId = p.id;
});
after(async () => { await sql.end(); });

// ── Aides ──────────────────────────────────────────────────────────────────
/** Crée une commande « en attente d'avance » comme le fait l'API (stock réservé, montants exacts). */
async function newOrder(opts: { price?: string; qty?: number; fee?: string; deadlineMin?: number } = {}) {
  const price = opts.price ?? "59.90";
  const qty = opts.qty ?? 1;
  const a = money.computeOrderAmounts([{ unitPrice: price, quantity: qty }], opts.fee ?? "7");
  const deadline = new Date(Date.now() + (opts.deadlineMin ?? 30) * 60_000);
  const [o] = await sql`
    INSERT INTO orders (customer_name, customer_phone, customer_city, customer_address, subtotal, delivery_fee, total, status,
                        payment_model, advance_required, advance_deadline_at, payment_method, payment_status, remaining_amount, access_token)
    VALUES ('Client Test','22123456','Tunis','adresse de test 12', ${money.toDecimalString(a.productsSubtotal)}, ${money.toDecimalString(a.deliveryFee)},
            ${money.toDecimalString(a.total)}, 'AWAITING_ADVANCE', 'ADVANCE_20', ${money.toDecimalString(a.advance)}, ${deadline},
            'ONLINE', 'UNPAID', ${money.toDecimalString(a.total)}, ${"tok" + Math.random().toString(36).slice(2).padEnd(30, "x")})
    RETURNING id`;
  await sql`INSERT INTO order_items (order_id, product_id, product_name, unit_price, quantity, line_total)
            VALUES (${o.id}, ${productId}, 'Pack test', ${price}, ${qty}, ${money.toDecimalString(a.productsSubtotal)})`;
  await sql`UPDATE products SET stock = stock - ${qty} WHERE id = ${productId}`;
  return { id: o.id as number, amounts: a };
}

const stock = async () => (await sql`SELECT stock FROM products WHERE id = ${productId}`)[0].stock as number;
const order = async (id: number) => (await sql`SELECT * FROM orders WHERE id = ${id}`)[0];
const txs = async (id: number) => await sql`SELECT * FROM payment_transactions WHERE order_id = ${id} ORDER BY id`;
const auditCount = async (id: number) => Number((await sql`SELECT count(*) FROM audit_log WHERE order_id = ${id}`)[0].count);

async function notify(
  type: string, reference: string, amount: number,
  o: { currency?: string; eventId?: string; secret?: string; mutate?: (b: string) => string } = {}
) {
  let body = JSON.stringify({ eventId: o.eventId ?? `evt_${++evSeq}`, type, providerReference: reference, amountMillimes: amount, currency: o.currency ?? "TND" });
  const signature = prov.signSimulationBody(body, o.secret ?? SECRET);
  if (o.mutate) body = o.mutate(body); // modification APRÈS signature : falsification
  return svc.applyProviderNotification("simulation", body, new Headers({ [prov.SIMULATION_SIGNATURE_HEADER]: signature }));
}

/** commande + transaction d'avance démarrée, prête à recevoir une notification */
async function started(o: Parameters<typeof newOrder>[0] = {}) {
  const ord = await newOrder(o);
  const t = await svc.startAdvancePayment(ord.id, "simulation");
  return { ...ord, tx: t, ref: t.providerReference as string };
}

async function paid(o: Parameters<typeof newOrder>[0] = {}) {
  const s = await started(o);
  const r = await notify("payment.succeeded", s.ref, s.amounts.advance);
  assert.equal(r.outcome, "applied");
  return s;
}

// ─────────────────────────────────────────────────────────────────────────────
test("montants : l'avance exigée vaut 20 % des produits, livraison exclue, pour les 5 paliers officiels", async () => {
  const expected: Record<string, string> = { "19.90": "3.980", "39.90": "7.980", "59.90": "11.980", "79.90": "15.980", "99": "19.800" };
  for (const [price, adv] of Object.entries(expected)) {
    const o = await newOrder({ price, fee: "8" });
    const row = await order(o.id);
    assert.equal(row.advance_required, adv, `avance pour ${price}`);
    assert.equal(row.status, "AWAITING_ADVANCE");
    assert.equal(row.advance_amount, "0.000", "aucune avance reçue tant que le prestataire n'a pas confirmé");
    await svc.cancelOrder(o.id, { id: staffAdmin, name: "admin" }, "nettoyage de test");
  }
});

test("démarrage du paiement : une transaction d'avance « pending » au montant exact ; relancer est idempotent", async () => {
  const o = await newOrder();
  const t1 = await svc.startAdvancePayment(o.id, "simulation");
  const t2 = await svc.startAdvancePayment(o.id, "simulation");
  assert.equal(t1.id, t2.id, "même tentative renvoyée");
  assert.equal(t1.status, "pending");
  assert.equal(t1.amountMillimes, 11980);
  assert.equal((await txs(o.id)).length, 1);
  assert.match(t1.providerReference ?? "", /^sim_/);
});

test("paiement confirmé : la commande n'est confirmée QUE par la notification serveur authentique", async () => {
  const s = await started();
  assert.equal((await order(s.id)).status, "AWAITING_ADVANCE", "avant notification : toujours en attente d'avance");
  const before = await auditCount(s.id);
  const r = await notify("payment.succeeded", s.ref, 11980);
  assert.deepEqual(r, { httpStatus: 200, outcome: "applied" });
  const o = await order(s.id);
  assert.equal(o.status, "CONFIRMED");
  assert.equal(o.payment_status, "PARTIAL_PAID");
  assert.equal(o.advance_amount, "11.980");
  assert.equal(o.remaining_amount, "54.920", "47,92 de produits + 7 de livraison");
  assert.equal(o.advance_deadline_at, null);
  assert.equal((await txs(s.id))[0].status, "paid");
  assert.equal(await auditCount(s.id), before + 1, "journal d'audit alimenté");
  const sum = await svc.getPaymentSummary(s.id);
  assert.equal(sum?.dueAtDeliveryMillimes, 54920);
  assert.equal(sum?.advanceReceivedMillimes, 11980);
});

test("paiement refusé : la commande reste en attente d'avance, la transaction passe à « failed », un nouvel essai est possible", async () => {
  const s = await started();
  const r = await notify("payment.failed", s.ref, 11980);
  assert.equal(r.outcome, "failed");
  assert.equal((await order(s.id)).status, "AWAITING_ADVANCE");
  assert.equal((await txs(s.id))[0].status, "failed");
  const retry = await svc.startAdvancePayment(s.id, "simulation");
  assert.notEqual(retry.id, s.tx.id);
  assert.equal((await txs(s.id)).length, 2);
  const ok = await notify("payment.succeeded", retry.providerReference as string, 11980);
  assert.equal(ok.outcome, "applied");
  assert.equal((await order(s.id)).status, "CONFIRMED");
});

test("notification reçue DEUX fois : aucun effet à la 2e (idempotence)", async () => {
  const s = await started();
  const eventId = "evt_double_" + s.id;
  assert.equal((await notify("payment.succeeded", s.ref, 11980, { eventId })).outcome, "applied");
  const auditsAfterFirst = await auditCount(s.id);
  const second = await notify("payment.succeeded", s.ref, 11980, { eventId });
  assert.deepEqual(second, { httpStatus: 200, outcome: "duplicate" });
  assert.equal(await auditCount(s.id), auditsAfterFirst);
  assert.equal((await txs(s.id)).length, 1);
  assert.equal(Number((await sql`SELECT count(*) FROM payment_events WHERE provider_event_id = ${eventId}`)[0].count), 1);
  assert.equal((await order(s.id)).advance_amount, "11.980", "l'avance n'est pas comptée deux fois");
  // un autre événement de succès pour la même transaction : pas de double comptage non plus
  assert.equal((await notify("payment.succeeded", s.ref, 11980)).outcome, "duplicate_success");
  assert.equal((await order(s.id)).advance_amount, "11.980");
});

test("notification falsifiée : signature invalide, secret erroné, corps modifié après signature → 401, aucun effet, journalisée", async () => {
  const s = await started();
  const bad = [
    await notify("payment.succeeded", s.ref, 11980, { secret: "un-autre-secret-0123456789" }),
    await notify("payment.succeeded", s.ref, 1, { mutate: (b) => b.replace(/"amountMillimes":\d+/, '"amountMillimes":11980') }),
    await svc.applyProviderNotification("simulation", "{}", new Headers()),
  ];
  for (const r of bad) assert.deepEqual(r, { httpStatus: 401, outcome: "rejected_signature" });
  assert.equal((await order(s.id)).status, "AWAITING_ADVANCE", "commande NON confirmée par une notification falsifiée");
  assert.equal((await txs(s.id))[0].status, "pending");
  assert.ok(Number((await sql`SELECT count(*) FROM payment_events WHERE signature_valid = false`)[0].count) >= 1);
});

test("prestataire non activé ou inconnu : 404, aucun effet", async () => {
  const r = await svc.applyProviderNotification("flouci", "{}", new Headers());
  assert.deepEqual(r, { httpStatus: 404, outcome: "provider_unavailable" });
});

test("montant ou devise inattendus : jamais « payé », commande signalée pour vérification", async () => {
  const s = await started();
  assert.equal((await notify("payment.succeeded", s.ref, 5000)).outcome, "amount_mismatch");
  assert.equal((await notify("payment.succeeded", s.ref, 11980, { currency: "EUR" })).outcome, "amount_mismatch");
  assert.equal((await notify("payment.succeeded", s.ref, 99999)).outcome, "amount_mismatch");
  const o = await order(s.id);
  assert.equal(o.status, "AWAITING_ADVANCE");
  assert.equal(o.needs_payment_review, true);
  assert.match(o.payment_review_reason, /écart de montant/);
  assert.equal((await txs(s.id))[0].status, "pending");
});

test("référence inconnue : traitée sans erreur, aucun effet", async () => {
  const r = await notify("payment.succeeded", "sim_inexistante", 11980);
  assert.equal(r.outcome, "unknown_transaction");
});

test("un échec reçu APRÈS un paiement réussi ne « dépaye » pas la transaction", async () => {
  const s = await paid();
  assert.equal((await notify("payment.failed", s.ref, 11980)).outcome, "ignored_after_paid");
  assert.equal((await txs(s.id))[0].status, "paid");
  assert.equal((await order(s.id)).status, "CONFIRMED");
});

test("état « processing » : la transaction passe en cours sans confirmer la commande", async () => {
  const s = await started();
  assert.equal((await notify("payment.processing", s.ref, 11980)).outcome, "processing");
  assert.equal((await txs(s.id))[0].status, "processing");
  assert.equal((await order(s.id)).status, "AWAITING_ADVANCE");
});

// ── Protection contre les doubles paiements ────────────────────────────────
test("protection base de données : une seule tentative d'avance en cours par commande", async () => {
  const o = await newOrder();
  await sql`INSERT INTO payment_transactions (order_id,kind,provider_code,amount_millimes,idempotency_key) VALUES (${o.id},'ADVANCE','simulation',11980,${"dp1-" + o.id})`;
  await assert.rejects(
    sql`INSERT INTO payment_transactions (order_id,kind,provider_code,amount_millimes,idempotency_key) VALUES (${o.id},'ADVANCE','simulation',11980,${"dp2-" + o.id})`,
    /payment_tx_one_inflight_advance|duplicate key/
  );
});

test("une avance déjà payée : toute nouvelle tentative est refusée", async () => {
  const s = await paid();
  await assert.rejects(svc.startAdvancePayment(s.id, "simulation"), (e: Error & { code?: string }) => e.code === "NOT_AWAITING_ADVANCE" || e.code === "ALREADY_PAID");
});

test("double encaissement par le prestataire (deux tentatives payées) : les deux sont enregistrées et la commande est signalée", async () => {
  const o = await newOrder();
  const [t1] = await sql`INSERT INTO payment_transactions (order_id,kind,provider_code,status,amount_millimes,idempotency_key,provider_reference) VALUES (${o.id},'ADVANCE','simulation','cancelled',11980,${"dbl1-" + o.id},${"sim_dbl1_" + o.id}) RETURNING *`;
  const [t2] = await sql`INSERT INTO payment_transactions (order_id,kind,provider_code,status,amount_millimes,idempotency_key,provider_reference) VALUES (${o.id},'ADVANCE','simulation','pending',11980,${"dbl2-" + o.id},${"sim_dbl2_" + o.id}) RETURNING *`;
  assert.equal((await notify("payment.succeeded", t2.provider_reference, 11980)).outcome, "applied");
  assert.equal((await notify("payment.succeeded", t1.provider_reference, 11980)).outcome, "double_payment");
  const rows = await txs(o.id);
  assert.equal(rows.filter((r) => r.status === "paid").length, 2, "l'argent reçu est enregistré, pas ignoré");
  const row = await order(o.id);
  assert.equal(row.needs_payment_review, true);
  assert.match(row.payment_review_reason, /double paiement/);
  assert.equal(row.advance_amount, "11.980", "l'avance reconnue n'est pas doublée automatiquement");
});

// ── Expiration, paiement tardif, annulations ───────────────────────────────
test("abandon du paiement : à l'échéance, la commande est annulée et le stock libéré", async () => {
  const stockBefore = await stock();
  const o = await newOrder({ deadlineMin: -5 }); // échéance déjà dépassée
  assert.equal(await stock(), stockBefore - 1);
  const t = await sql`INSERT INTO payment_transactions (order_id,kind,provider_code,status,amount_millimes,idempotency_key) VALUES (${o.id},'ADVANCE','simulation','pending',11980,${"exp-" + o.id}) RETURNING id`;
  assert.ok(t[0].id);
  const done = await svc.expireUnpaidAdvances();
  assert.ok(done.includes(o.id));
  assert.equal((await order(o.id)).status, "CANCELLED");
  assert.equal((await txs(o.id))[0].status, "cancelled");
  assert.equal(await stock(), stockBefore, "stock libéré");
});

test("paiement en cours de traitement à l'échéance : la commande n'est PAS expirée", async () => {
  const o = await newOrder({ deadlineMin: -5 });
  await sql`INSERT INTO payment_transactions (order_id,kind,provider_code,status,amount_millimes,idempotency_key) VALUES (${o.id},'ADVANCE','simulation','processing',11980,${"exp2-" + o.id})`;
  const done = await svc.expireUnpaidAdvances();
  assert.ok(!done.includes(o.id));
  assert.equal((await order(o.id)).status, "AWAITING_ADVANCE");
  await sql`UPDATE payment_transactions SET status = 'cancelled' WHERE order_id = ${o.id}`;
  await svc.expireUnpaidAdvances();
});

test("paiement TARDIF après annulation : enregistré, commande signalée, jamais ignoré ; réactivation possible si le stock le permet", async () => {
  const stockBefore = await stock();
  const o = await newOrder({ deadlineMin: -5 });
  const [t] = await sql`INSERT INTO payment_transactions (order_id,kind,provider_code,status,amount_millimes,idempotency_key,provider_reference) VALUES (${o.id},'ADVANCE','simulation','pending',11980,${"late-" + o.id},${"sim_late_" + o.id}) RETURNING *`;
  await svc.expireUnpaidAdvances();
  assert.equal((await order(o.id)).status, "CANCELLED");

  const r = await notify("payment.succeeded", t.provider_reference, 11980);
  assert.equal(r.outcome, "late_payment");
  const row = await order(o.id);
  assert.equal(row.status, "CANCELLED", "pas de résurrection automatique");
  assert.equal(row.needs_payment_review, true);
  assert.equal((await txs(o.id))[0].status, "paid", "l'argent reçu est enregistré");

  const res = await svc.reactivateAfterLatePayment(o.id, { id: staffAdmin, name: "admin" });
  assert.equal(res.netAdvanceMillimes, 11980);
  const after = await order(o.id);
  assert.equal(after.status, "CONFIRMED");
  assert.equal(after.advance_amount, "11.980");
  assert.equal(after.needs_payment_review, false);
  assert.equal(await stock(), stockBefore - 1, "stock revérifié puis réservé");
});

test("réactivation refusée si le stock est épuisé", async () => {
  const o = await newOrder({ deadlineMin: -5 });
  const [t] = await sql`INSERT INTO payment_transactions (order_id,kind,provider_code,status,amount_millimes,idempotency_key,provider_reference) VALUES (${o.id},'ADVANCE','simulation','pending',11980,${"late2-" + o.id},${"sim_late2_" + o.id}) RETURNING *`;
  await svc.expireUnpaidAdvances();
  await notify("payment.succeeded", t.provider_reference, 11980);
  const saved = await stock();
  await sql`UPDATE products SET stock = 0 WHERE id = ${productId}`;
  await assert.rejects(svc.reactivateAfterLatePayment(o.id, { id: staffAdmin, name: "admin" }), (e: Error & { code?: string }) => e.code === "INSUFFICIENT_STOCK");
  assert.equal((await order(o.id)).status, "CANCELLED");
  await sql`UPDATE products SET stock = ${saved} WHERE id = ${productId}`;
});

test("annulation avant paiement : stock libéré, tentative annulée, aucun remboursement", async () => {
  const stockBefore = await stock();
  const s = await started();
  const r = await svc.cancelOrder(s.id, { id: staffAdmin, name: "admin" }, "client injoignable");
  assert.equal(r.advanceNeedsDecision, false);
  assert.equal((await order(s.id)).status, "CANCELLED");
  assert.equal((await txs(s.id))[0].status, "cancelled");
  assert.equal(await stock(), stockBefore);
  assert.equal(Number((await sql`SELECT count(*) FROM refunds WHERE order_id = ${s.id}`)[0].count), 0);
});

test("annulation APRÈS paiement de l'avance : aucune décision automatique, remboursement à demander explicitement", async () => {
  const s = await paid();
  const r = await svc.cancelOrder(s.id, { id: staffAdmin, name: "admin" }, "client change d'avis");
  assert.equal(r.advanceNeedsDecision, true);
  const row = await order(s.id);
  assert.equal(row.status, "CANCELLED");
  assert.equal(row.needs_payment_review, true);
  assert.match(row.payment_review_reason, /décision de remboursement/);
  assert.equal(Number((await sql`SELECT count(*) FROM refunds WHERE order_id = ${s.id}`)[0].count), 0, "aucun remboursement automatique, aucune clause « non remboursable » automatique");
  assert.equal((await txs(s.id))[0].status, "paid", "l'avance reste payée tant qu'une décision n'est pas prise");
});

// ── Remboursements ─────────────────────────────────────────────────────────
test("remboursement TOTAL : transaction « refunded », avance nette à 0, statut de paiement « REFUNDED »", async () => {
  const s = await paid();
  await svc.cancelOrder(s.id, { id: staffAdmin, name: "admin" }, "annulation");
  const rf = await svc.requestRefund({ transactionId: s.tx.id, amountMillimes: 11980, reason: "annulation client", staff: { id: staffAdmin, name: "admin" }, idempotencyKey: "rf-total-" + s.id });
  assert.equal(rf.status, "pending");
  const done = await svc.processRefund(rf.id, { id: staffAdmin, name: "admin" });
  assert.equal(done.status, "succeeded");
  const t = (await txs(s.id))[0];
  assert.equal(t.status, "refunded");
  assert.equal(t.refunded_millimes, 11980);
  const row = await order(s.id);
  assert.equal(row.payment_status, "REFUNDED");
  assert.equal(row.advance_amount, "0.000");
  assert.equal(row.needs_payment_review, false);
});

test("remboursement PARTIEL puis complément : « partially_refunded » puis « refunded » ; dépassement refusé ; clé idempotente", async () => {
  const s = await paid();
  const staff = { id: staffAdmin, name: "admin" };
  const r1 = await svc.requestRefund({ transactionId: s.tx.id, amountMillimes: 5000, reason: "geste commercial", staff, idempotencyKey: "rf-p1-" + s.id });
  const again = await svc.requestRefund({ transactionId: s.tx.id, amountMillimes: 5000, reason: "geste commercial", staff, idempotencyKey: "rf-p1-" + s.id });
  assert.equal(again.id, r1.id, "même clé : pas de second remboursement");
  await svc.processRefund(r1.id, staff);
  assert.equal((await txs(s.id))[0].status, "partially_refunded");
  assert.equal((await order(s.id)).advance_amount, "6.980");
  assert.equal((await order(s.id)).remaining_amount, "59.920", "66,90 de total − 6,98 d'avance nette : le solde dû augmente de 5,00");

  await assert.rejects(svc.requestRefund({ transactionId: s.tx.id, amountMillimes: 7000, reason: "trop", staff, idempotencyKey: "rf-p2-" + s.id }), (e: Error & { code?: string }) => e.code === "EXCEEDS_REFUNDABLE");
  const r3 = await svc.requestRefund({ transactionId: s.tx.id, amountMillimes: 6980, reason: "solde", staff, idempotencyKey: "rf-p3-" + s.id });
  await svc.processRefund(r3.id, staff);
  assert.equal((await txs(s.id))[0].status, "refunded");
  // traiter deux fois le même remboursement ne rembourse pas deux fois
  await svc.processRefund(r3.id, staff);
  assert.equal((await txs(s.id))[0].refunded_millimes, 11980);
});

test("remboursement : montants invalides ou transaction non payée refusés ; la base interdit de rembourser plus que payé", async () => {
  const s = await started(); // pending
  const staff = { id: staffAdmin, name: "admin" };
  await assert.rejects(svc.requestRefund({ transactionId: s.tx.id, amountMillimes: 1000, reason: "x", staff, idempotencyKey: "rf-np-" + s.id }), (e: Error & { code?: string }) => e.code === "NOT_REFUNDABLE");
  await assert.rejects(svc.requestRefund({ transactionId: s.tx.id, amountMillimes: 0, reason: "x", staff, idempotencyKey: "rf-0-" + s.id }), (e: Error & { code?: string }) => e.code === "INVALID_AMOUNT");
  await assert.rejects(svc.requestRefund({ transactionId: s.tx.id, amountMillimes: -5, reason: "x", staff, idempotencyKey: "rf-n-" + s.id }), (e: Error & { code?: string }) => e.code === "INVALID_AMOUNT");
  await assert.rejects(sql`UPDATE payment_transactions SET refunded_millimes = 999999 WHERE id = ${s.tx.id}`, /payment_tx_refund_bounds|check constraint/);
});

// ── Encaissement du solde ──────────────────────────────────────────────────
async function shipped(opts: Parameters<typeof newOrder>[0] = {}) {
  const s = await paid(opts);
  await sql`UPDATE orders SET status = 'SHIPPED', delivered_by = ${staffLivreur} WHERE id = ${s.id}`;
  return s;
}

test("encaissement du solde : EXACTEMENT le montant dû (54,92 DT), une seule fois, sans toucher au statut de livraison", async () => {
  const s = await shipped();
  const r = await svc.collectBalance(s.id, { id: staffLivreur, name: "livreur" });
  assert.equal(r.collectedMillimes, 54920);
  const row = await order(s.id);
  assert.equal(row.payment_status, "FULLY_PAID");
  assert.equal(row.status, "SHIPPED", "le paiement ne change pas le statut de livraison");
  assert.equal(row.remaining_amount, "0.000");
  const bal = (await txs(s.id)).find((t) => t.kind === "BALANCE");
  assert.equal(bal?.amount_millimes, 54920);
  assert.equal(bal?.collected_by, staffLivreur);
  await assert.rejects(svc.collectBalance(s.id, { id: staffLivreur, name: "livreur" }), (e: Error & { code?: string }) => e.code === "ALREADY_COLLECTED");
  assert.equal((await txs(s.id)).filter((t) => t.kind === "BALANCE").length, 1, "jamais deux encaissements");
});

test("encaissement : la fonction n'accepte aucun montant ; le dû dépend uniquement des transactions vérifiées", async () => {
  assert.equal(svc.collectBalance.length, 2, "signature (orderId, collector) : pas de paramètre de montant");
  const s = await shipped();
  // même si quelqu'un modifie la colonne affichée, le dû est recalculé depuis les transactions
  await sql`UPDATE orders SET remaining_amount = '0.010' WHERE id = ${s.id}`;
  const r = await svc.collectBalance(s.id, { id: staffLivreur, name: "livreur" });
  assert.equal(r.collectedMillimes, 54920);
});

test("encaissement refusé : avance non vérifiée, commande non expédiée, paiement signalé", async () => {
  const a = await started();
  await sql`UPDATE orders SET status = 'SHIPPED' WHERE id = ${a.id}`; // contournement direct de test
  await assert.rejects(svc.collectBalance(a.id, { id: staffLivreur, name: "l" }), (e: Error & { code?: string }) => e.code === "ADVANCE_NOT_VERIFIED");
  const b = await paid();
  await assert.rejects(svc.collectBalance(b.id, { id: staffLivreur, name: "l" }), (e: Error & { code?: string }) => e.code === "NOT_SHIPPED");
  const c = await shipped();
  await sql`UPDATE orders SET needs_payment_review = true WHERE id = ${c.id}`;
  await assert.rejects(svc.collectBalance(c.id, { id: staffLivreur, name: "l" }), (e: Error & { code?: string }) => e.code === "PAYMENT_REVIEW");
});

test("encaissement après remboursement partiel de l'avance : le livreur encaisse le nouveau montant dû, jamais plus", async () => {
  const s = await shipped();
  const staff = { id: staffAdmin, name: "admin" };
  const rf = await svc.requestRefund({ transactionId: s.tx.id, amountMillimes: 5000, reason: "geste", staff, idempotencyKey: "rf-col-" + s.id });
  await svc.processRefund(rf.id, staff);
  const r = await svc.collectBalance(s.id, { id: staffLivreur, name: "livreur" });
  assert.equal(r.collectedMillimes, 54920 + 5000);
  // total payé net = avance nette + solde = total de la commande
  const sum = await svc.getPaymentSummary(s.id);
  assert.equal((sum?.advanceReceivedMillimes ?? 0) + (sum?.balanceCollectedMillimes ?? 0), sum?.totalMillimes);
  assert.equal(sum?.dueAtDeliveryMillimes, 0);
});

// ── Indépendance paiement / livraison et machine d'état ────────────────────
test("statut de paiement indépendant du statut de livraison : livrer ne change pas le paiement, payer ne change pas la livraison", async () => {
  const s = await shipped();
  const beforePay = (await order(s.id)).payment_status;
  await status.updateOrderStatus(s.id, "DELIVERED", { staffId: staffLivreur, staffName: "livreur" });
  const afterDelivery = await order(s.id);
  assert.equal(afterDelivery.status, "DELIVERED");
  assert.equal(afterDelivery.payment_status, beforePay, "la livraison ne marque pas payé");
  assert.equal(afterDelivery.payment_status, "PARTIAL_PAID");
});

test("aucun membre du personnel ne peut confirmer une commande dont l'avance n'est pas vérifiée", async () => {
  const s = await started();
  await assert.rejects(status.updateOrderStatus(s.id, "CONFIRMED", { staffId: staffAdmin, staffName: "admin" }), /Transition invalide/);
  await assert.rejects(status.updateOrderStatus(s.id, "PREPARING", { staffId: staffAdmin, staffName: "admin" }), /Transition invalide/);
  await assert.rejects(status.updateOrderStatus(s.id, "SHIPPED", { staffId: staffAdmin, staffName: "admin" }), /Transition invalide/);
  assert.equal((await order(s.id)).status, "AWAITING_ADVANCE");
});

test("annulation par la machine d'état d'une commande « avance » : stock libéré et avance signalée", async () => {
  const stockBefore = await stock();
  const s = await paid();
  await status.updateOrderStatus(s.id, "CANCELLED", { staffId: staffAdmin, staffName: "admin", note: "test" });
  assert.equal(await stock(), stockBefore);
  const row = await order(s.id);
  assert.equal(row.status, "CANCELLED");
  assert.equal(row.needs_payment_review, true);
});

test("contraintes de base : montant nul ou négatif, devise autre que TND, clé d'idempotence dupliquée refusés", async () => {
  const o = await newOrder();
  await assert.rejects(sql`INSERT INTO payment_transactions (order_id,kind,provider_code,amount_millimes,idempotency_key) VALUES (${o.id},'ADVANCE','s',0,'c0')`, /amount_positive|check constraint/);
  await assert.rejects(sql`INSERT INTO payment_transactions (order_id,kind,provider_code,amount_millimes,idempotency_key) VALUES (${o.id},'ADVANCE','s',-5,'c1')`, /amount_positive|check constraint/);
  await assert.rejects(sql`INSERT INTO payment_transactions (order_id,kind,provider_code,amount_millimes,currency,idempotency_key) VALUES (${o.id},'ADVANCE','s',100,'EUR','c2')`, /currency_tnd|check constraint/);
  await sql`INSERT INTO payment_transactions (order_id,kind,provider_code,status,amount_millimes,idempotency_key) VALUES (${o.id},'ADVANCE','s','cancelled',100,'cdup')`;
  await assert.rejects(sql`INSERT INTO payment_transactions (order_id,kind,provider_code,status,amount_millimes,idempotency_key) VALUES (${o.id},'ADVANCE','s','cancelled',100,'cdup')`, /idempotency_unique|duplicate key/);
});

test("concurrence : 10 notifications identiques simultanées → un seul traitement", async () => {
  const s = await started();
  const eventId = "evt_concurrent_" + s.id;
  const results = await Promise.all(Array.from({ length: 10 }, () => notify("payment.succeeded", s.ref, 11980, { eventId })));
  assert.equal(results.filter((r) => r.outcome === "applied").length, 1);
  assert.equal(results.filter((r) => r.outcome === "duplicate").length, 9);
  assert.equal((await order(s.id)).advance_amount, "11.980");
  assert.equal((await txs(s.id)).filter((t) => t.status === "paid").length, 1);
});

test("concurrence : 5 encaissements simultanés du solde → un seul réussit", async () => {
  const s = await shipped();
  const results = await Promise.allSettled(Array.from({ length: 5 }, () => svc.collectBalance(s.id, { id: staffLivreur, name: "livreur" })));
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal((await txs(s.id)).filter((t) => t.kind === "BALANCE").length, 1);
});
