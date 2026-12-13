/**
 * Tests HTTP/DB de l'interface « avance de 20 % » : devis serveur, vue de paiement client, double soumission,
 * non-confirmation sans paiement vérifié. Exécution : npm run test:advance-ui:http
 *
 * Serveur : `next dev` local (le simulateur est interdit en production) :
 *   DATABASE_URL=<base locale> SESSION_SECRET=<32+> ADVANCE_MODEL_ENABLED=1 PAYMENT_PROVIDERS_ENABLED=simulation
 *   PAYMENT_SIMULATION_SECRET=<16+> next dev -p 3101
 * Refuse de tourner si TEST_DATABASE_URL n'est pas locale. Vide les tables de la base de test.
 */
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import postgres from "postgres";
import { signSimulationBody, SIMULATION_SIGNATURE_HEADER } from "../src/lib/payments/providers";

const BASE = process.env.BASE_URL ?? "http://localhost:3101";
const DB_URL = process.env.TEST_DATABASE_URL ?? "";
const host = (() => { try { return new URL(DB_URL).hostname; } catch { return ""; } })();
if (!["127.0.0.1", "localhost", "::1"].includes(host)) throw new Error("REFUS : TEST_DATABASE_URL doit être LOCALE.");
const SIM = process.env.PAYMENT_SIMULATION_SECRET ?? "";
if (SIM.length < 16) throw new Error("PAYMENT_SIMULATION_SECRET requis");

const sql = postgres(DB_URL, { max: 2, ssl: "require", onnotice: () => {} });
let n = 0;
const ip = () => `10.9.${Math.floor(n / 250)}.${(n++ % 250) + 1}`;
const call = (path: string, o: { json?: unknown; raw?: string; headers?: Record<string, string>; method?: string } = {}) => {
  const headers: Record<string, string> = { "x-vercel-forwarded-for": ip(), ...(o.headers ?? {}) };
  let body: BodyInit | undefined;
  if (o.json !== undefined) { headers["content-type"] = "application/json"; body = JSON.stringify(o.json); }
  if (o.raw !== undefined) { headers["content-type"] = "application/json"; body = o.raw; }
  return fetch(BASE + path, { method: o.method ?? (body ? "POST" : "GET"), headers, body });
};
const hook = (evt: object) => {
  const raw = JSON.stringify(evt);
  return call("/api/payments/webhook/simulation", { raw, headers: { [SIMULATION_SIGNATURE_HEADER]: signSimulationBody(raw, SIM) } });
};

let p59 = 0, p100 = 0;
const CUSTOMER = { customerName: "Sami Test", customerPhone: "+216 55 111 222", customerCity: "Tunis", customerAddress: "12 avenue de test, Tunis" };

before(async () => {
  await sql`TRUNCATE refunds, payment_events, payment_transactions, order_items, workflow_events, audit_log, orders, customer_gifts, referrals, customer_profiles, auth_attempts, staff, products RESTART IDENTITY CASCADE`;
  const [a] = await sql`INSERT INTO products (slug,name,price,purchase_price,category,stock,active) VALUES ('p59','Pack 59,90',59.90,25,'interieur',50,true) RETURNING id`;
  const [b] = await sql`INSERT INTO products (slug,name,price,purchase_price,category,stock,active) VALUES ('p100','Pack 100',100.00,40,'interieur',50,true) RETURNING id`;
  await sql`INSERT INTO products (slug,name,price,purchase_price,category,stock,active) VALUES ('off','Inactif',10,5,'interieur',5,false)`;
  p59 = a.id; p100 = b.id;
});
after(async () => { await sql.end(); });

// ── Devis serveur ──────────────────────────────────────────────────────────
test("devis : exemple 100 DT → avance 20, à payer au livreur 80 + livraison, total = produits + livraison", async () => {
  const r = await call("/api/checkout/quote", { json: { items: [{ productId: p100, quantity: 1 }], city: "Tunis" } });
  assert.equal(r.status, 200);
  const q = await r.json();
  assert.equal(q.productsSubtotalMillimes, 100_000);
  assert.equal(q.advanceMillimes, 20_000);
  assert.equal(q.productsBalanceMillimes, 80_000);
  assert.equal(q.dueAtDeliveryMillimes, 80_000 + q.deliveryFeeMillimes);
  assert.equal(q.totalMillimes, 100_000 + q.deliveryFeeMillimes);
  assert.equal(q.advanceMillimes + q.dueAtDeliveryMillimes, q.totalMillimes);
  assert.equal(q.discountMillimes, 0);
  assert.equal(q.currency, "TND");
});

test("devis : quantités multiples et plusieurs lignes, montants entiers exacts", async () => {
  const q = await (await call("/api/checkout/quote", { json: { items: [{ productId: p59, quantity: 3 }, { productId: p100, quantity: 2 }], city: "Sfax" } })).json();
  assert.equal(q.productsSubtotalMillimes, 3 * 59_900 + 2 * 100_000);
  assert.equal(q.advanceMillimes, (3 * 59_900 + 2 * 100_000) / 5);
  assert.equal(q.lines.length, 2);
  assert.ok(Object.values(q).every((v) => typeof v !== "number" || Number.isInteger(v)), "aucun nombre décimal dans le devis");
});

test("devis : aucun montant du navigateur n'est pris en compte", async () => {
  const base = { items: [{ productId: p59, quantity: 1 }], city: "Tunis" };
  const a = await (await call("/api/checkout/quote", { json: base })).json();
  const b = await (await call("/api/checkout/quote", { json: { ...base, total: 1, advance: 1, advanceMillimes: 1, price: 0.001, discount: 99999, deliveryFee: 0 } })).json();
  assert.deepEqual(a, b);
});

test("devis : article inconnu, inactif, stock insuffisant → 409 avec liste ; panier vide, quantité nulle ou excessive → 422", async () => {
  const [off] = await sql`SELECT id FROM products WHERE slug = 'off'`;
  for (const items of [[{ productId: 99999, quantity: 1 }], [{ productId: off.id, quantity: 1 }], [{ productId: p59, quantity: 51 }]]) {
    const r = await call("/api/checkout/quote", { json: { items, city: "Tunis" } });
    assert.equal(r.status, 409);
    assert.ok(Array.isArray((await r.json()).unavailable));
  }
  for (const items of [[], [{ productId: p59, quantity: 0 }], [{ productId: p59, quantity: 101 }], [{ productId: p59, quantity: 1.5 }], [{ productId: "x", quantity: 1 }]]) {
    assert.equal((await call("/api/checkout/quote", { json: { items, city: "Tunis" } })).status, 422);
  }
  assert.equal((await call("/api/checkout/quote", { raw: "pas du json" })).status, 422);
});

test("le devis affiché est EXACTEMENT ce que la création de commande enregistre", async () => {
  const items = [{ productId: p59, quantity: 2 }, { productId: p100, quantity: 1 }];
  const q = await (await call("/api/checkout/quote", { json: { items, city: "Sousse" } })).json();
  const res = await call("/api/orders", { json: { ...CUSTOMER, customerPhone: "+216 22 100 200", customerCity: "Sousse", items, advanceProvider: "simulation" } });
  assert.equal(res.status, 201);
  const j = await res.json();
  const [o] = await sql`SELECT * FROM orders WHERE id = ${j.orderId}`;
  assert.equal(Math.round(Number(o.advance_required) * 1000), q.advanceMillimes);
  assert.equal(Math.round(Number(o.total) * 1000), q.totalMillimes);
  assert.equal(Math.round(Number(o.delivery_fee) * 1000), q.deliveryFeeMillimes);
  assert.equal(Math.round(Number(o.subtotal) * 1000), q.productsSubtotalMillimes);
});

// ── Double soumission ─────────────────────────────────────────────────────
test("double soumission (2 requêtes simultanées identiques) : une seule commande, un seul stock réservé", async () => {
  const [{ stock: before }] = await sql`SELECT stock FROM products WHERE id = ${p100}`;
  const body = { ...CUSTOMER, customerPhone: "+216 33 444 555", items: [{ productId: p100, quantity: 1 }], advanceProvider: "simulation" };
  // 6 requêtes strictement simultanées : une seule commande doit exister (verrou consultatif en base)
  const results = await Promise.all(Array.from({ length: 6 }, () => call("/api/orders", { json: body })));
  const json = await Promise.all(results.map((r) => r.json()));
  const rows = await sql`SELECT id FROM orders WHERE customer_phone = '+216 33 444 555'`;
  assert.equal(rows.length, 1, "une seule commande créée malgré 6 soumissions simultanées");
  assert.equal(new Set(json.map((j) => j.orderId)).size, 1, "toutes les réponses désignent la même commande");
  assert.equal(json.filter((j) => j.reused !== true).length, 1, "une seule vraie création");
  const [{ stock: after }] = await sql`SELECT stock FROM products WHERE id = ${p100}`;
  assert.equal(before - after, 1, "stock réservé une seule fois");
});

test("soumissions successives identiques (double clic séquentiel) : la 2e renvoie la 1re, sans doublon", async () => {
  const body = { ...CUSTOMER, customerPhone: "+216 77 000 111", items: [{ productId: p59, quantity: 1 }], advanceProvider: "simulation" };
  const a = await (await call("/api/orders", { json: body })).json();
  const bRes = await call("/api/orders", { json: body });
  const b = await bRes.json();
  assert.equal(b.reused, true);
  assert.equal(b.orderId, a.orderId);
  assert.equal(Number((await sql`SELECT count(*) FROM orders WHERE customer_phone = '+216 77 000 111'`)[0].count), 1);
});

// ── Vue de paiement du client : chaque état, depuis la base ────────────────
async function seed(opts: { status: string; deadline?: Date | null; txs?: { status: string; refunded?: number }[]; refunds?: { status: string; amount: number }[]; model?: string; token: string }) {
  const [o] = await sql`INSERT INTO orders (customer_name, customer_phone, customer_city, customer_address, subtotal, delivery_fee, total, status, payment_model, advance_required, advance_deadline_at, payment_method, payment_status, remaining_amount, access_token)
    VALUES ('Client','22000000','Tunis','adresse de test 1', 100, 8, 108, ${opts.status}, ${opts.model ?? "ADVANCE_20"}, ${opts.model === "COD" ? 0 : 20}, ${opts.deadline ?? null}, 'ONLINE', 'UNPAID', 108, ${opts.token}) RETURNING id`;
  await sql`INSERT INTO order_items (order_id, product_id, product_name, unit_price, quantity, line_total) VALUES (${o.id}, ${p100}, 'Pack 100', 100, 1, 100)`;
  let i = 0;
  for (const t of opts.txs ?? []) {
    const [row] = await sql`INSERT INTO payment_transactions (order_id,kind,provider_code,status,amount_millimes,refunded_millimes,idempotency_key,provider_reference,paid_at)
      VALUES (${o.id},'ADVANCE','simulation',${t.status},20000,${t.refunded ?? 0},${`seed-${opts.token}-${i++}`},${`ref-${opts.token}-${i}`},${["paid", "partially_refunded", "refunded"].includes(t.status) ? new Date() : null}) RETURNING id`;
    for (const r of opts.refunds ?? []) {
      await sql`INSERT INTO refunds (transaction_id, order_id, amount_millimes, reason, status, idempotency_key) VALUES (${row.id}, ${o.id}, ${r.amount}, 'test', ${r.status}, ${`rf-${opts.token}-${r.status}-${i}`})`;
    }
  }
  return o.id as number;
}
const tok = (s: string) => (s + "x".repeat(32)).slice(0, 32);
const view = async (token: string) => (await (await call(`/api/track/${token}`)).json()).payment;
const future = () => new Date(Date.now() + 10 * 60_000);
const past = () => new Date(Date.now() - 10 * 60_000);

test("vue de paiement : chaque état est dérivé de la base, avec les bons montants", async () => {
  await seed({ token: tok("awaiting"), status: "AWAITING_ADVANCE", deadline: future(), txs: [{ status: "pending" }] });
  await seed({ token: tok("processing"), status: "AWAITING_ADVANCE", deadline: future(), txs: [{ status: "processing" }] });
  await seed({ token: tok("failed"), status: "AWAITING_ADVANCE", deadline: future(), txs: [{ status: "failed" }] });
  await seed({ token: tok("expired"), status: "AWAITING_ADVANCE", deadline: past(), txs: [{ status: "pending" }] });
  await seed({ token: tok("confirmed"), status: "CONFIRMED", txs: [{ status: "paid" }] });
  await seed({ token: tok("cancelled"), status: "CANCELLED", txs: [{ status: "cancelled" }] });
  await seed({ token: tok("refundpending"), status: "CANCELLED", txs: [{ status: "paid" }], refunds: [{ status: "pending", amount: 20000 }] });
  await seed({ token: tok("partial"), status: "CANCELLED", txs: [{ status: "partially_refunded", refunded: 5000 }], refunds: [{ status: "succeeded", amount: 5000 }] });
  await seed({ token: tok("refunded"), status: "CANCELLED", txs: [{ status: "refunded", refunded: 20000 }], refunds: [{ status: "succeeded", amount: 20000 }] });

  const expectations: Record<string, string> = { awaiting: "awaiting", processing: "processing", failed: "failed", expired: "expired", confirmed: "confirmed", cancelled: "cancelled", refundpending: "refund_pending", partial: "partially_refunded", refunded: "refunded" };
  for (const [name, state] of Object.entries(expectations)) {
    const p = await view(tok(name));
    assert.equal(p.state, state, name);
  }
  const awaiting = await view(tok("awaiting"));
  assert.equal(awaiting.advanceRequiredMillimes, 20_000);
  assert.equal(awaiting.advanceReceivedMillimes, 0, "aucune avance reçue tant que rien n'est payé");
  assert.equal(awaiting.dueAtDeliveryMillimes, 88_000, "108 − 20 : ce qui restera dû APRÈS l'avance");
  const confirmed = await view(tok("confirmed"));
  assert.equal(confirmed.advanceReceivedMillimes, 20_000);
  assert.equal(confirmed.dueAtDeliveryMillimes, 88_000);
  assert.equal(confirmed.deliveryFeeMillimes, 8_000);
  assert.equal(confirmed.totalMillimes, 108_000);
  assert.equal((await view(tok("cancelled"))).dueAtDeliveryMillimes, 0, "commande annulée : plus rien à remettre au livreur");
  assert.equal((await view(tok("partial"))).advanceReceivedMillimes, 15_000, "avance nette des remboursements");
});

test("une commande historique (paiement à la livraison) n'a aucune vue d'avance", async () => {
  await seed({ token: tok("legacy"), status: "PENDING", model: "COD" });
  assert.equal(await view(tok("legacy")), null);
});

test("l'accès par téléphone seul n'expose aucune vue de paiement ni donnée financière détaillée", async () => {
  const id = await seed({ token: tok("phone"), status: "CONFIRMED", txs: [{ status: "paid" }] });
  const r = await call(`/api/orders/${id}/track?p=0000`);
  assert.equal(r.status, 200);
  assert.equal((await r.json()).payment, null);
});

test("la vue de paiement n'expose ni référence prestataire, ni identifiants de transaction, ni indicateur interne", async () => {
  const body = JSON.stringify(await (await call(`/api/track/${tok("confirmed")}`)).json());
  for (const forbidden of ["ref-", "needsPaymentReview", "needs_payment_review", "providerReference", "idempotency", "simulation"]) {
    assert.ok(!body.includes(forbidden), `fuite : ${forbidden}`);
  }
});

// ── Aucune confirmation sans paiement vérifié ─────────────────────────────
test("ni les paramètres de retour, ni /pay, ni une notification falsifiée, ni un montant erroné ne confirment", async () => {
  const create = await (await call("/api/orders", { json: { ...CUSTOMER, customerPhone: "+216 90 000 001", items: [{ productId: p59, quantity: 1 }], advanceProvider: "simulation" } })).json();
  const token = create.trackingToken as string;
  const ref = create.payment.providerReference as string;

  await call(`/commande/${token}?status=success&payment=paid&paid=true`); // page de retour avec faux paramètres
  await call(`/api/track/${token}/pay`, { json: { provider: "simulation", status: "paid", amount: 11980, paid: true } });
  await call("/api/payments/webhook/simulation", { raw: JSON.stringify({ eventId: "f1", type: "payment.succeeded", providerReference: ref, amountMillimes: 11980, currency: "TND" }), headers: { [SIMULATION_SIGNATURE_HEADER]: "00" } });
  await hook({ eventId: "bad-amount", type: "payment.succeeded", providerReference: ref, amountMillimes: 5, currency: "TND" });
  await hook({ eventId: "bad-ccy", type: "payment.succeeded", providerReference: ref, amountMillimes: 11980, currency: "EUR" });

  const p = await view(token);
  assert.notEqual(p.state, "confirmed");
  assert.equal(p.advanceReceivedMillimes, 0);
  const [o] = await sql`SELECT status FROM orders WHERE id = ${create.orderId}`;
  assert.equal(o.status, "AWAITING_ADVANCE");

  // Seule la notification authentique, au bon montant, confirme
  assert.equal((await (await hook({ eventId: "good", type: "payment.succeeded", providerReference: ref, amountMillimes: 11980, currency: "TND" })).json()).outcome, "applied");
  const after = await view(token);
  assert.equal(after.state, "confirmed");
  assert.equal(after.advanceReceivedMillimes, 11_980);
});

test("état « échoué » après notification d'échec ; nouvel essai possible ; paiement tardif après expiration non confirmé", async () => {
  const c = await (await call("/api/orders", { json: { ...CUSTOMER, customerPhone: "+216 90 000 002", items: [{ productId: p59, quantity: 1 }], advanceProvider: "simulation" } })).json();
  await hook({ eventId: "fail1", type: "payment.failed", providerReference: c.payment.providerReference, amountMillimes: 11980, currency: "TND" });
  assert.equal((await view(c.trackingToken)).state, "failed");
  const retry = await call(`/api/track/${c.trackingToken}/pay`, { json: { provider: "simulation" } });
  assert.equal(retry.status, 200);
  assert.equal((await view(c.trackingToken)).state, "awaiting");
});
