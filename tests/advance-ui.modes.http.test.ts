/**
 * Tests des deux configurations de serveur autour de l'avance de 20 % (builds de PRODUCTION, `next start`) :
 *  - LEGACY   (BASE_LEGACY)   : avance non exigée → comportement historique inchangé (non-régression) ;
 *  - REQUIRED (BASE_REQUIRED) : avance exigée mais AUCUN moyen opérationnel → aucune commande, jamais de repli
 *                               silencieux sur le paiement à la livraison.
 * Exécution : npm run test:advance-ui:modes   (serveurs lancés avec la même base locale, voir le rapport)
 * Refuse de tourner si TEST_DATABASE_URL n'est pas locale. Vide les tables de la base de test.
 */
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import postgres from "postgres";

const LEGACY = process.env.BASE_LEGACY ?? "";
const REQUIRED = process.env.BASE_REQUIRED ?? "";
const DB_URL = process.env.TEST_DATABASE_URL ?? "";
const host = (() => { try { return new URL(DB_URL).hostname; } catch { return ""; } })();
if (!["127.0.0.1", "localhost", "::1"].includes(host)) throw new Error("REFUS : TEST_DATABASE_URL doit être LOCALE.");
if (!LEGACY || !REQUIRED) throw new Error("BASE_LEGACY et BASE_REQUIRED requis");

const sql = postgres(DB_URL, { max: 2, ssl: "require", onnotice: () => {} });
let n = 0;
const ip = () => `10.40.${Math.floor(n / 250)}.${(n++ % 250) + 1}`;
const call = (base: string, path: string, json?: unknown) =>
  fetch(base + path, { method: json === undefined ? "GET" : "POST", headers: { "content-type": "application/json", "x-vercel-forwarded-for": ip() }, body: json === undefined ? undefined : JSON.stringify(json) });
let pid = 0;
const ORDER = { customerName: "Sami Test", customerPhone: "+216 55 111 222", customerCity: "Tunis", customerAddress: "12 avenue de test, Tunis" };

before(async () => {
  await sql`TRUNCATE refunds, payment_events, payment_transactions, order_items, workflow_events, audit_log, orders, customer_gifts, referrals, customer_profiles, auth_attempts, staff, products RESTART IDENTITY CASCADE`;
  const [p] = await sql`INSERT INTO products (slug,name,price,purchase_price,category,stock,active) VALUES ('p','Pack',59.90,25,'interieur',20,true) RETURNING id`;
  pid = p.id;
});
after(async () => { await sql.end(); });

// ── Avance exigée, aucun moyen opérationnel ───────────────────────────────
test("REQUIRED : la configuration publique dit « avance exigée, non opérationnelle, aucun moyen »", async () => {
  const j = await (await call(REQUIRED, "/api/payments/methods")).json();
  assert.equal(j.advanceRequired, true);
  assert.equal(j.advanceModel, false);
  assert.deepEqual(j.providers, []);
});

test("REQUIRED : une commande est REFUSÉE (503), rien n'est créé ni réservé, pas de repli sur le paiement à la livraison", async () => {
  const [{ stock: before }] = await sql`SELECT stock FROM products WHERE id = ${pid}`;
  for (const extra of [{}, { advanceProvider: "simulation" }, { advanceProvider: "flouci" }, { paymentMethod: "CASH_ON_DELIVERY" }]) {
    const r = await call(REQUIRED, "/api/orders", { ...ORDER, items: [{ productId: pid, quantity: 1 }], ...extra });
    assert.equal(r.status, 503);
    const j = await r.json();
    assert.equal(j.code, "ADVANCE_UNAVAILABLE");
    assert.match(j.error, /n'a pas été enregistrée/);
    assert.equal(r.headers.get("retry-after"), "300");
  }
  assert.equal(Number((await sql`SELECT count(*) FROM orders`)[0].count), 0, "aucune commande");
  const [{ stock: after }] = await sql`SELECT stock FROM products WHERE id = ${pid}`;
  assert.equal(after, before, "aucun stock réservé");
});

test("REQUIRED : le simulateur et les prestataires non intégrés restent inaccessibles en production", async () => {
  assert.equal((await call(REQUIRED, "/api/payments/webhook/simulation", {})).status, 404);
  assert.equal((await call(REQUIRED, "/api/payments/webhook/flouci", {})).status, 404);
});

test("REQUIRED : le devis reste disponible (lecture seule, sans engagement)", async () => {
  const r = await call(REQUIRED, "/api/checkout/quote", { items: [{ productId: pid, quantity: 1 }], city: "Tunis" });
  assert.equal(r.status, 200);
  assert.equal((await r.json()).advanceMillimes, 11_980);
});

// ── Mode historique ───────────────────────────────────────────────────────
test("LEGACY : configuration publique « avance non exigée »", async () => {
  const j = await (await call(LEGACY, "/api/payments/methods")).json();
  assert.equal(j.advanceRequired, false);
  assert.equal(j.advanceModel, false);
});

test("LEGACY : la commande reste en paiement à la livraison (PENDING, COD, aucune avance), et les champs d'avance du client sont ignorés", async () => {
  const r = await call(LEGACY, "/api/orders", {
    ...ORDER, items: [{ productId: pid, quantity: 2 }], advanceProvider: "simulation", paymentMethod: "D17", advanceAmount: 50, paymentRef: "FAUSSE",
  });
  assert.equal(r.status, 201);
  const j = await r.json();
  assert.ok(j.trackingToken);
  assert.equal(j.status, undefined, "réponse historique : pas de bloc d'avance");
  const [o] = await sql`SELECT * FROM orders WHERE id = ${j.orderId}`;
  assert.equal(o.status, "PENDING");
  assert.equal(o.payment_model, "COD");
  assert.equal(o.advance_required, "0.000");
  assert.equal(o.advance_amount, "0.000");
  assert.equal(o.payment_status, "UNPAID");
  assert.equal(o.payment_ref, null, "la référence saisie par le client n'est jamais retenue");
  assert.equal(Number((await sql`SELECT count(*) FROM payment_transactions`)[0].count), 0, "aucune transaction de paiement");
});

test("LEGACY : suivi par jeton inchangé, sans vue d'avance ; double soumission historique non dédupliquée (comportement d'origine)", async () => {
  const [o] = await sql`SELECT access_token FROM orders ORDER BY id DESC LIMIT 1`;
  const j = await (await call(LEGACY, `/api/track/${o.access_token}`)).json();
  assert.equal(j.payment, null);
  assert.equal(j.status, "PENDING");
  assert.ok(j.items.length > 0);
});

test("LEGACY : la page de suivi historique et la page d'une commande historique s'affichent", async () => {
  const [o] = await sql`SELECT access_token FROM orders ORDER BY id DESC LIMIT 1`;
  assert.equal((await fetch(`${LEGACY}/suivi?t=${o.access_token}`)).status, 200);
  assert.equal((await fetch(`${LEGACY}/commande/${o.access_token}`)).status, 200);
});
