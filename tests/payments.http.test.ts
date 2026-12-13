/**
 * Tests HTTP du parcours « avance de 20 % » contre un serveur Next.js LOCAL (mode développement) branché sur une
 * base PostgreSQL de test locale. Exécution : npm run test:payments:http
 *
 * Serveur (le simulateur de paiement est INTERDIT en production par le code : il faut `next dev`) :
 *   DATABASE_URL=<base locale> SESSION_SECRET=<32+> ADVANCE_MODEL_ENABLED=1 PAYMENT_PROVIDERS_ENABLED=simulation
 *   PAYMENT_SIMULATION_SECRET=<16+> next dev -p 3101
 * Ce fichier refuse de tourner si TEST_DATABASE_URL n'est pas locale. Il vide les tables de la base de test.
 */
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import postgres from "postgres";
import { hashPassword } from "../src/lib/password";
import { signSimulationBody, SIMULATION_SIGNATURE_HEADER } from "../src/lib/payments/providers";

const BASE = process.env.BASE_URL ?? "http://localhost:3101";
const DB_URL = process.env.TEST_DATABASE_URL ?? "";
const host = (() => { try { return new URL(DB_URL).hostname; } catch { return ""; } })();
if (!["127.0.0.1", "localhost", "::1"].includes(host)) throw new Error("REFUS : TEST_DATABASE_URL doit être LOCALE.");
const SIM_SECRET = process.env.PAYMENT_SIMULATION_SECRET ?? "";
if (SIM_SECRET.length < 16) throw new Error("PAYMENT_SIMULATION_SECRET requis (identique à celui du serveur)");

const sql = postgres(DB_URL, { max: 2, ssl: "require", onnotice: () => {} });
const PW = "motdepasse-de-test-1234";
let ipN = 0;
const ip = () => `10.5.${Math.floor(ipN / 250)}.${(ipN++ % 250) + 1}`;
let productId = 0;

async function http(path: string, o: { method?: string; json?: unknown; cookie?: string; form?: FormData; headers?: Record<string, string>; raw?: string } = {}) {
  const headers: Record<string, string> = { "x-vercel-forwarded-for": ip(), ...(o.headers ?? {}) };
  if (o.cookie) headers.cookie = o.cookie;
  let body: BodyInit | undefined;
  if (o.json !== undefined) { headers["content-type"] = "application/json"; body = JSON.stringify(o.json); }
  if (o.form) body = o.form;
  if (o.raw !== undefined) { headers["content-type"] = "application/json"; body = o.raw; }
  return fetch(BASE + path, { method: o.method ?? (body ? "POST" : "GET"), headers, body, redirect: "manual" });
}
async function login(email: string) {
  const r = await http("/api/admin/login", { json: { email, password: PW } });
  const m = /e2b_session=([^;]+)/.exec(r.headers.get("set-cookie") ?? "");
  assert.equal(r.status, 200, "connexion de test");
  return `e2b_session=${m![1]}`;
}
async function webhook(body: object, secret = SIM_SECRET, tamper?: (b: string) => string) {
  let raw = JSON.stringify(body);
  const sig = signSimulationBody(raw, secret);
  if (tamper) raw = tamper(raw);
  return http("/api/payments/webhook/simulation", { raw, headers: { [SIMULATION_SIGNATURE_HEADER]: sig } });
}
const orderRow = async (id: number) => (await sql`SELECT * FROM orders WHERE id = ${id}`)[0];

const ORDER = {
  customerName: "Sami Test", customerPhone: "+216 55 111 222", customerCity: "Tunis",
  customerAddress: "12 avenue de test, Tunis", items: [{ productId: 0, quantity: 1 }],
};

before(async () => {
  await sql`TRUNCATE refunds, payment_events, payment_transactions, order_items, workflow_events, audit_log, orders, customer_gifts, referrals, customer_profiles, auth_attempts, staff, products RESTART IDENTITY CASCADE`;
  const h = hashPassword(PW);
  await sql`INSERT INTO staff (name,email,role,active,password_hash) VALUES ('admin','admin@test.tn','ADMIN',true,${h}),('agent','agent@test.tn','AGENT',true,${h})`;
  const [p] = await sql`INSERT INTO products (slug,name,price,purchase_price,category,stock,active) VALUES ('pack','Pack test',59.90,25,'interieur',100,true) RETURNING id`;
  productId = p.id;
  ORDER.items[0].productId = productId;
});
after(async () => { await sql.end(); });

let created: { orderId: number; token: string; ref: string; deliveryFee: string; txId: number };

test("moyens de paiement : le modèle avance est actif et seul le simulateur est proposé", async () => {
  const j = await (await http("/api/payments/methods")).json();
  assert.equal(j.advanceModel, true);
  assert.equal(j.advancePercent, 20);
  assert.deepEqual(j.providers.map((p: { code: string }) => p.code), ["simulation"]);
});

test("commande sans moyen de paiement d'avance, ou avec un prestataire non intégré : refusée (422)", async () => {
  assert.equal((await http("/api/orders", { json: ORDER })).status, 422);
  assert.equal((await http("/api/orders", { json: { ...ORDER, advanceProvider: "flouci" } })).status, 422);
  assert.equal((await http("/api/orders", { json: { ...ORDER, advanceProvider: "konnect" } })).status, 422);
  assert.equal(Number((await sql`SELECT count(*) FROM orders`)[0].count), 0, "aucune commande créée");
});

test("création : montants calculés par le serveur ; les montants et références du client sont IGNORÉS", async () => {
  const res = await http("/api/orders", {
    json: { ...ORDER, advanceProvider: "simulation", paymentMethod: "CASH_ON_DELIVERY", advanceAmount: 0.01, paymentRef: "FAUSSE-REFERENCE", total: 1 },
  });
  assert.equal(res.status, 201);
  const j = await res.json();
  assert.equal(j.status, "AWAITING_ADVANCE");
  assert.equal(j.amounts.productsSubtotal, "59.90");
  assert.equal(j.amounts.advance, "11.980", "20 % de 59,90 DT, livraison exclue");
  assert.ok(j.payment?.providerReference?.startsWith("sim_"));
  const o = await orderRow(j.orderId);
  assert.equal(o.status, "AWAITING_ADVANCE");
  assert.equal(o.payment_model, "ADVANCE_20");
  assert.equal(o.advance_required, "11.980");
  assert.equal(o.advance_amount, "0.000", "aucune avance reçue tant que le prestataire n'a pas confirmé");
  assert.equal(o.payment_ref, null, "la référence fournie par le client n'est pas retenue");
  assert.equal(o.payment_method, "ONLINE");
  assert.equal(o.payment_status, "UNPAID");
  const total = Number(o.subtotal) + Number(o.delivery_fee);
  assert.equal(Number(o.total), total);
  assert.equal(j.amounts.dueAtDeliveryAfterAdvance, (total - 11.98).toFixed(3));
  created = { orderId: j.orderId, token: j.trackingToken, ref: j.payment.providerReference, deliveryFee: o.delivery_fee, txId: j.payment.transactionId };
});

test("ni une redirection du navigateur, ni une déclaration du client ne confirme la commande", async () => {
  // le client « revient » de chez le prestataire : consulter le suivi, relancer le paiement, appeler le webhook en GET
  const t1 = await (await http(`/api/track/${created.token}`)).json();
  assert.equal(t1.status, "AWAITING_ADVANCE");
  await http(`/suivi?t=${created.token}&success=true&payment_status=paid`);
  const pay = await http(`/api/track/${created.token}/pay`, { json: { provider: "simulation", status: "paid", amount: 11980 } });
  assert.equal(pay.status, 200);
  assert.equal((await http("/api/payments/webhook/simulation")).status, 405, "le webhook n'accepte que POST");
  assert.equal((await http(`/api/track/${created.token}/pay`, { json: { provider: "flouci" } })).status, 422);
  const o = await orderRow(created.orderId);
  assert.equal(o.status, "AWAITING_ADVANCE");
  assert.equal(o.advance_amount, "0.000");
  assert.equal((await sql`SELECT status FROM payment_transactions WHERE id = ${created.txId}`)[0].status, "pending");
});

test("le personnel ne peut pas confirmer une commande dont l'avance n'est pas vérifiée (route de statut)", async () => {
  const admin = await login("admin@test.tn");
  const agent = await login("agent@test.tn");
  for (const cookie of [admin, agent]) {
    for (const s of ["CONFIRMED", "PREPARING", "SHIPPED", "DELIVERED"]) {
      const r = await http(`/api/orders/${created.orderId}/status`, { method: "PATCH", cookie, json: { status: s } });
      assert.equal(r.status, 409, `${s} doit être refusé`);
    }
  }
  assert.equal((await orderRow(created.orderId)).status, "AWAITING_ADVANCE");
});

test("notification falsifiée, mauvais secret, montant modifié : 401, commande non confirmée", async () => {
  const evt = { eventId: "http_evt_1", type: "payment.succeeded", providerReference: created.ref, amountMillimes: 11980, currency: "TND" };
  assert.equal((await webhook(evt, "un-autre-secret-0123456789")).status, 401);
  assert.equal((await webhook({ ...evt, amountMillimes: 1 }, SIM_SECRET, (b) => b.replace('"amountMillimes":1', '"amountMillimes":11980'))).status, 401);
  assert.equal((await http("/api/payments/webhook/simulation", { raw: JSON.stringify(evt) })).status, 401, "sans signature");
  assert.equal((await orderRow(created.orderId)).status, "AWAITING_ADVANCE");
});

test("montant incorrect dans une notification authentique : jamais « payé »", async () => {
  const r = await webhook({ eventId: "http_evt_bad", type: "payment.succeeded", providerReference: created.ref, amountMillimes: 2000, currency: "TND" });
  assert.equal(r.status, 200);
  assert.equal((await r.json()).outcome, "amount_mismatch");
  const o = await orderRow(created.orderId);
  assert.equal(o.status, "AWAITING_ADVANCE");
  assert.equal(o.needs_payment_review, true);
  await sql`UPDATE orders SET needs_payment_review = false, payment_review_reason = NULL WHERE id = ${created.orderId}`;
});

test("notification authentique : la commande est confirmée, montants exacts ; rejouée, sans effet", async () => {
  const evt = { eventId: "http_evt_ok", type: "payment.succeeded", providerReference: created.ref, amountMillimes: 11980, currency: "TND" };
  const r = await webhook(evt);
  assert.equal(r.status, 200);
  assert.equal((await r.json()).outcome, "applied");
  const o = await orderRow(created.orderId);
  assert.equal(o.status, "CONFIRMED");
  assert.equal(o.payment_status, "PARTIAL_PAID");
  assert.equal(o.advance_amount, "11.980");
  const total = Number(o.total);
  assert.equal(o.remaining_amount, (total - 11.98).toFixed(3));
  const replay = await webhook(evt);
  assert.equal(replay.status, 200);
  assert.equal((await replay.json()).outcome, "duplicate");
  assert.equal((await orderRow(created.orderId)).advance_amount, "11.980");
  const t = await (await http(`/api/track/${created.token}`)).json();
  assert.equal(t.status, "CONFIRMED");
});

test("back-office : le panneau affiche total, avance attendue/reçue, solde, livraison et montant à encaisser", async () => {
  const admin = await login("admin@test.tn");
  const html = await (await http(`/admin/orders/${created.orderId}`, { cookie: admin })).text();
  assert.ok(html.includes('data-testid="advance-panel"'), "panneau présent");
  const o = await orderRow(created.orderId);
  const total = Number(o.total);
  const due = total - 11.98;
  const fmt = (n: number) => n.toFixed(2).replace(".", ",") + " DT";
  assert.ok(html.includes("11,98 DT"), "avance attendue et reçue 11,98 DT");
  assert.ok(html.includes(fmt(total)), `total ${fmt(total)}`);
  assert.ok(html.includes(fmt(due)), `montant à encaisser ${fmt(due)}`);
  assert.ok(html.includes(fmt(Number(o.delivery_fee))), "frais de livraison affichés");
  assert.ok(html.includes("sim_"), "référence du paiement affichée");
});

test("tentative de modifier l'avance par le formulaire d'administration : sans effet sur une commande « avance »", async () => {
  const admin = await login("admin@test.tn");
  // Témoin positif : la même saisie fonctionne sur une commande historique (COD), donc le banc de test agit réellement
  const [legacy] = await sql`INSERT INTO orders (customer_name,customer_phone,customer_city,customer_address,subtotal,delivery_fee,total,status,payment_method,payment_status,remaining_amount,access_token)
    VALUES ('Legacy','22000001','Tunis','adresse historique 1',40,7,47,'PENDING','CASH_ON_DELIVERY','UNPAID',47,'legacytoken-0123456789abcdefghij') RETURNING id`;
  const page = async (id: number) => (await http(`/admin/orders/${id}`, { cookie: admin })).text();
  const ids = async (id: number) => [...(await page(id)).matchAll(/name="\$ACTION_ID_([0-9a-f]+)"/g)].map((m) => m[1]);
  const fire = async (id: number) => {
    for (const a of await ids(id)) {
      const f = new FormData();
      f.set(`$ACTION_ID_${a}`, "");
      f.set("orderId", String(id)); f.set("mode", "HYBRID"); f.set("paymentMethod", "D17");
      f.set("advanceAmount", "10"); f.set("paymentRef", "SAISIE-MANUELLE");
      await http(`/admin/orders/${id}`, { method: "POST", cookie: admin, form: f });
    }
  };
  await fire(legacy.id);
  const legacyAfter = await orderRow(legacy.id);
  // Tous les formulaires de la page se déclenchent : seule l'action de saisie manuelle écrit la référence et le moyen
  assert.equal(legacyAfter.payment_ref, "SAISIE-MANUELLE", "TÉMOIN POSITIF : la saisie manuelle fonctionne sur une commande historique");
  assert.equal(legacyAfter.payment_method, "D17");

  // Nouvelle commande « avance » en attente : la même saisie ne doit rien changer
  const res = await http("/api/orders", { json: { ...ORDER, customerPhone: "+216 55 333 444", advanceProvider: "simulation" } });
  const { orderId } = await res.json();
  await fire(orderId);
  const o = await orderRow(orderId);
  assert.equal(o.advance_amount, "0.000");
  assert.equal(o.payment_ref, null, "la référence saisie à la main est refusée");
  assert.equal(o.payment_method, "ONLINE", "le moyen saisi à la main est refusé");
  assert.equal(o.status, "AWAITING_ADVANCE");
  assert.equal(o.payment_status, "UNPAID");
});

test("l'agent ne peut pas modifier l'avance exigée ni encaisser (actions refusées côté serveur)", async () => {
  const agent = await login("agent@test.tn");
  const [o] = await sql`SELECT id, advance_required FROM orders WHERE id = ${created.orderId}`;
  const html = await (await http(`/admin/orders/${o.id}`, { cookie: agent })).text();
  const ids = [...html.matchAll(/name="\$ACTION_ID_([0-9a-f]+)"/g)].map((m) => m[1]);
  for (const a of ids) {
    const f = new FormData();
    f.set(`$ACTION_ID_${a}`, ""); f.set("orderId", String(o.id));
    f.set("advanceRequired", "0.001"); f.set("advanceAmount", "0.001"); f.set("amount", "0.001"); f.set("remainingAmount", "0.001");
    await http(`/admin/orders/${o.id}`, { method: "POST", cookie: agent, form: f });
  }
  const after = (await sql`SELECT advance_required, advance_amount, payment_status FROM orders WHERE id = ${o.id}`)[0];
  assert.equal(after.advance_required, o.advance_required);
  assert.equal(after.advance_amount, "11.980");
  assert.equal(after.payment_status, "PARTIAL_PAID");
});
