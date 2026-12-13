/**
 * Tests de bout en bout de sécurité — exécution : npm run test:security:e2e
 *
 * Ils tirent de VRAIES requêtes HTTP contre un serveur de production local (`next start`) branché sur
 * une base PostgreSQL de TEST locale. Ils créent des comptes, des commandes, des sessions réelles.
 *
 * GARDE-FOU : refuse de s'exécuter si TEST_DATABASE_URL ne pointe pas vers localhost/127.0.0.1.
 * Il ne peut donc jamais toucher la production. Il VIDE les tables de la base de test au démarrage.
 *
 * Prérequis :
 *   TEST_DATABASE_URL=postgresql://postgres@127.0.0.1:5433/e2b_test   (base locale avec le schéma appliqué)
 *   serveur : DATABASE_URL=<même base> SESSION_SECRET=<32+ caractères> next start -p 3100
 *   et le MÊME SESSION_SECRET dans l'environnement de ce test.
 */
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import postgres from "postgres";
import { hashPassword } from "../src/lib/password";

const BASE = process.env.BASE_URL ?? "http://localhost:3100";
const DB_URL = process.env.TEST_DATABASE_URL ?? "";

// ── Garde-fou : base locale uniquement ───────────────────────────────────────
const host = (() => { try { return new URL(DB_URL).hostname; } catch { return ""; } })();
if (!["127.0.0.1", "localhost", "::1"].includes(host)) {
  throw new Error("REFUS : TEST_DATABASE_URL doit pointer vers une base LOCALE (127.0.0.1/localhost). Aucun test lancé.");
}
const sql = postgres(DB_URL, { max: 2, ssl: "require", onnotice: () => {} });

let ipCounter = 0;
const freshIp = () => `10.1.${Math.floor(ipCounter / 250)}.${(ipCounter++ % 250) + 1}`;

type Opts = { method?: string; cookie?: string; ip?: string; json?: unknown; form?: FormData };
async function http(path: string, o: Opts = {}) {
  const headers: Record<string, string> = { "x-vercel-forwarded-for": o.ip ?? freshIp() };
  if (o.cookie) headers.cookie = o.cookie;
  let body: BodyInit | undefined;
  if (o.json !== undefined) { headers["content-type"] = "application/json"; body = JSON.stringify(o.json); }
  if (o.form) body = o.form;
  return fetch(BASE + path, { method: o.method ?? (body ? "POST" : "GET"), headers, body, redirect: "manual" });
}

async function login(email: string, password: string, ip?: string) {
  const res = await http("/api/admin/login", { json: { email, password }, ip });
  const setCookie = res.headers.get("set-cookie") ?? "";
  const m = /e2b_session=([^;]+)/.exec(setCookie);
  return { res, cookie: m ? `e2b_session=${m[1]}` : "", setCookie };
}

const PW = "motdepasse-de-test-1234";
const ids: Record<string, number> = {};
let productId = 0;
const orderIds: Record<string, number> = {};

async function insertOrder(opts: { phone: string; status?: string; deliveredBy?: number | null; paid?: boolean; name?: string; token?: string }) {
  const [o] = await sql`
    INSERT INTO orders (customer_name, customer_phone, customer_city, customer_address, subtotal, delivery_fee, total,
                        status, payment_method, payment_status, remaining_amount, delivered_by, access_token)
    VALUES (${opts.name ?? "Ahmed Test"}, ${opts.phone}, 'Tunis', '1 rue de test, Tunis', 40, 7, 47,
            ${opts.status ?? "PENDING"}, 'CASH_ON_DELIVERY', ${opts.paid ? "FULLY_PAID" : "UNPAID"},
            ${opts.paid ? "0.000" : "47.000"}, ${opts.deliveredBy ?? null}, ${opts.token ?? null})
    RETURNING id`;
  await sql`INSERT INTO order_items (order_id, product_id, product_name, unit_price, quantity, line_total)
            VALUES (${o.id}, ${productId}, 'Produit test', 40, 1, 40)`;
  return o.id as number;
}

before(async () => {
  await sql`TRUNCATE order_items, workflow_events, audit_log, orders, customer_gifts, referrals, customer_profiles, auth_attempts, staff, products RESTART IDENTITY CASCADE`;
  const h = hashPassword(PW);
  for (const [key, role] of [["admin", "ADMIN"], ["agent", "AGENT"], ["livreur1", "LIVREUR"], ["livreur2", "LIVREUR"], ["inactif", "AGENT"]] as const) {
    const [r] = await sql`INSERT INTO staff (name, email, role, active, password_hash)
                          VALUES (${key}, ${key + "@test.tn"}, ${role}, ${key !== "inactif"}, ${h}) RETURNING id`;
    ids[key] = r.id;
  }
  const [p] = await sql`INSERT INTO products (slug, name, price, purchase_price, category, stock, active)
                        VALUES ('produit-test', 'Produit test', 40, 20, 'interieur', 500, true) RETURNING id`;
  productId = p.id;
});

after(async () => { await sql.end(); });

// ─────────────────────────────────────────────────────────────────────────────
// 1. Connexion et cookies
// ─────────────────────────────────────────────────────────────────────────────
test("connexion réussie : cookie httpOnly, SameSite=lax, Secure en production", async () => {
  const { res, setCookie } = await login("admin@test.tn", PW);
  assert.equal(res.status, 200);
  assert.match(setCookie, /HttpOnly/i);
  assert.match(setCookie, /SameSite=lax/i);
  assert.match(setCookie, /Secure/i);
  assert.match(setCookie, /Max-Age=28800/);
});

test("mauvais mot de passe, email inconnu et compte inactif : même réponse 401", async () => {
  const a = await login("admin@test.tn", "faux-mot-de-passe");
  const b = await login("inconnu@test.tn", PW);
  const c = await login("inactif@test.tn", PW);
  for (const r of [a, b, c]) assert.equal(r.res.status, 401);
  const bodies = await Promise.all([a.res.text(), b.res.text(), c.res.text()]);
  assert.equal(new Set(bodies).size, 1, "les messages d'erreur doivent être identiques");
});

test("corps de requête null ou invalide : 400 et non 500", async () => {
  const r1 = await http("/api/admin/login", { json: null });
  assert.equal(r1.status, 400);
  const r2 = await http("/api/admin/login", { json: { email: 5, password: [] } });
  assert.equal(r2.status, 400);
});

// ─────────────────────────────────────────────────────────────────────────────
// 2. Limitation des tentatives et déni de service du compte
// ─────────────────────────────────────────────────────────────────────────────
test("6e essai depuis la même adresse + même email : 429, même avec le bon mot de passe", async () => {
  const ip = freshIp();
  for (let i = 0; i < 5; i++) assert.equal((await login("agent@test.tn", "faux", ip)).res.status, 401);
  assert.equal((await login("agent@test.tn", "faux", ip)).res.status, 429);
  assert.equal((await login("agent@test.tn", PW, ip)).res.status, 429, "bon mot de passe refusé tant que le blocage dure");
});

test("DÉNI DE SERVICE : le blocage depuis une adresse ne verrouille PAS le compte pour son propriétaire ailleurs", async () => {
  const attacker = freshIp();
  for (let i = 0; i < 6; i++) await login("livreur1@test.tn", "faux", attacker);
  const owner = await login("livreur1@test.tn", PW, freshIp());
  assert.equal(owner.res.status, 200);
});

test("rafale parallèle (20 requêtes simultanées) : le plafond de 5 tient (atomicité)", async () => {
  const ip = freshIp();
  const results = await Promise.all(Array.from({ length: 20 }, () => login("livreur2@test.tn", "faux", ip)));
  const unauthorized = results.filter((r) => r.res.status === 401).length;
  const limited = results.filter((r) => r.res.status === 429).length;
  assert.ok(unauthorized <= 5, `au plus 5 essais doivent passer, observé : ${unauthorized}`);
  assert.equal(unauthorized + limited, 20);
});

test("attaque répartie : au-delà de 100 essais/heure sur un email, tout est bloqué (coût du déni de service)", { timeout: 120_000 }, async () => {
  await sql`DELETE FROM auth_attempts WHERE key = 'login:email:admin@test.tn'`;
  let blockedAt = -1;
  for (let i = 1; i <= 110; i++) {
    const r = await login("admin@test.tn", "faux", freshIp());
    if (r.res.status === 429) { blockedAt = i; break; }
  }
  assert.ok(blockedAt > 90, `le blocage global ne doit pas survenir avant ~100 essais (observé : ${blockedAt})`);
  const owner = await login("admin@test.tn", PW, freshIp());
  assert.equal(owner.res.status, 429, "limite connue : le compte est verrouillé pour tous pendant la fenêtre");
  await sql`DELETE FROM auth_attempts WHERE key LIKE 'login:%'`; // réinitialisation de test
});

// ─────────────────────────────────────────────────────────────────────────────
// 3. Sessions et autorisations par rôle sur les pages
// ─────────────────────────────────────────────────────────────────────────────
test("pages d'administration : accès réels par rôle (contrôle serveur, base réelle)", async () => {
  const admin = await login("admin@test.tn", PW);
  const agent = await login("agent@test.tn", PW);
  const livreur = await login("livreur1@test.tn", PW);
  const loc = (r: Response) => r.headers.get("location") ?? "";

  assert.equal((await http("/admin/dashboard", { cookie: admin.cookie })).status, 200);
  assert.ok(loc(await http("/admin/dashboard", { cookie: agent.cookie })).includes("/admin/orders"));
  assert.ok(loc(await http("/admin/dashboard", { cookie: livreur.cookie })).includes("/admin/tournee"));
  assert.equal((await http("/admin/orders", { cookie: agent.cookie })).status, 200);
  assert.ok(loc(await http("/admin/orders", { cookie: livreur.cookie })).includes("/admin/tournee"));
  assert.ok(loc(await http("/admin/staff", { cookie: agent.cookie })).includes("/admin/orders"));
  assert.equal((await http("/admin/tournees", { cookie: agent.cookie })).status, 200, "/admin/tournees autorisé pour AGENT");
  assert.equal((await http("/admin/tournee", { cookie: livreur.cookie })).status, 200);
});

test("compte désactivé après connexion : jeton encore valide mais accès refusé immédiatement", async () => {
  const s = await login("agent@test.tn", PW);
  assert.equal((await http("/admin/orders", { cookie: s.cookie })).status, 200);
  await sql`UPDATE staff SET active = false WHERE email = 'agent@test.tn'`;
  const res = await http("/admin/orders", { cookie: s.cookie });
  assert.ok((res.headers.get("location") ?? "").includes("/admin/login"));
  await sql`UPDATE staff SET active = true WHERE email = 'agent@test.tn'`;
});

test("rôle rétrogradé en base : le jeton ancien ne donne plus les droits ADMIN", async () => {
  const s = await login("livreur2@test.tn", PW);
  await sql`UPDATE staff SET role = 'AGENT' WHERE email = 'livreur2@test.tn'`;
  // Le jeton annonce LIVREUR ; la base dit AGENT : /admin/tournee (ADMIN, LIVREUR) doit être refusé par le layout
  const res = await http("/admin/tournee", { cookie: s.cookie });
  assert.notEqual(res.status, 200);
  await sql`UPDATE staff SET role = 'LIVREUR' WHERE email = 'livreur2@test.tn'`;
});

test("changement de mot de passe : toutes les anciennes sessions sont invalidées", async () => {
  const s = await login("agent@test.tn", PW);
  assert.equal((await http("/admin/orders", { cookie: s.cookie })).status, 200);
  const [old] = await sql`SELECT password_hash FROM staff WHERE email = 'agent@test.tn'`;
  await sql`UPDATE staff SET password_hash = ${hashPassword("autre-mot-de-passe-5678")} WHERE email = 'agent@test.tn'`;
  assert.ok(((await http("/admin/orders", { cookie: s.cookie })).headers.get("location") ?? "").includes("/admin/login"));
  await sql`UPDATE staff SET password_hash = ${old.password_hash} WHERE email = 'agent@test.tn'`;
});

// ─────────────────────────────────────────────────────────────────────────────
// 4. Route de statut : rôles, propriété, machine d'état
// ─────────────────────────────────────────────────────────────────────────────
test("PATCH /api/orders/[id]/status : refus sans session, par rôle, par propriété, par transition", async () => {
  const mine = await insertOrder({ phone: "22111111", status: "SHIPPED", deliveredBy: ids.livreur1 });
  const other = await insertOrder({ phone: "22222222", status: "SHIPPED", deliveredBy: ids.livreur2 });
  const pending = await insertOrder({ phone: "22333333", status: "PENDING", deliveredBy: ids.livreur1 });
  const patch = (id: number, status: string, cookie?: string, extra: object = {}) =>
    http(`/api/orders/${id}/status`, { method: "PATCH", cookie, json: { status, ...extra } });
  const l1 = (await login("livreur1@test.tn", PW)).cookie;
  const ag = (await login("agent@test.tn", PW)).cookie;

  assert.equal((await patch(mine, "DELIVERED")).status, 401, "sans session");
  assert.equal((await patch(other, "DELIVERED", l1)).status, 404, "commande d'un autre livreur");
  assert.equal((await patch(mine, "CANCELLED", l1)).status, 403, "livreur : statut interdit");
  const r = await patch(pending, "DELIVERED", l1, { courierRemarks: "NE DOIT PAS ÊTRE ENREGISTRÉ" });
  assert.equal(r.status, 409, "transition illégale PENDING → DELIVERED");
  const [row] = await sql`SELECT courier_remarks FROM orders WHERE id = ${pending}`;
  assert.equal(row.courier_remarks, null, "remarques non écrites si la transition échoue");
  assert.equal((await patch(mine, "DELIVERED", l1, { courierRemarks: "ok" })).status, 200, "livreur sur sa commande expédiée");
  assert.equal((await patch(pending, "CONFIRMED", ag)).status, 200, "agent : transition valide");
  orderIds.shipped = other;
});

// ─────────────────────────────────────────────────────────────────────────────
// 5. Actions serveur réelles (formulaires Next.js) : encaissement
// ─────────────────────────────────────────────────────────────────────────────
// Une action serveur n'est exécutable que depuis la page qui la contient. On poste donc sur la page de détail
// de la commande avec les identifiants d'action publiés dans son HTML, avec un TÉMOIN POSITIF (ADMIN) pour
// prouver que le banc de test déclenche réellement l'action.
test("action d'encaissement : ADMIN la déclenche (témoin), AGENT refusé par l'action, LIVREUR bloqué avant la page, anonyme redirigé", async () => {
  const admin = (await login("admin@test.tn", PW)).cookie;
  const agent = (await login("agent@test.tn", PW)).cookie;
  const livreur = (await login("livreur1@test.tn", PW)).cookie;
  const order = await insertOrder({ phone: "22777777", status: "SHIPPED", deliveredBy: ids.livreur1 });

  const html = await (await http(`/admin/orders/${order}`, { cookie: admin })).text();
  const actionIds = [...html.matchAll(/name="\$ACTION_ID_([0-9a-f]+)"/g)].map((m) => m[1]);
  assert.ok(actionIds.length >= 3, "identifiants d'actions introuvables : banc de test inexploitable");

  const reset = () => sql`UPDATE orders SET payment_status = 'UNPAID', remaining_amount = '47.000', delivery_notes = NULL, courier_remarks = NULL WHERE id = ${order}`;
  const state = async () => (await sql`SELECT payment_status FROM orders WHERE id = ${order}`)[0].payment_status as string;
  const fireAll = async (cookie?: string) => {
    const statuses: number[] = [];
    for (const a of actionIds) {
      const form = new FormData();
      form.set(`$ACTION_ID_${a}`, "");
      form.set("orderId", String(order));
      statuses.push((await http(`/admin/orders/${order}`, { method: "POST", cookie, form })).status);
    }
    return statuses;
  };

  await reset();
  await fireAll(admin);
  assert.equal(await state(), "FULLY_PAID", "TÉMOIN POSITIF : l'ADMIN déclenche bien l'encaissement par le formulaire");

  await reset();
  await fireAll(agent);
  assert.equal(await state(), "UNPAID", "AGENT : l'action d'encaissement (ADMIN, LIVREUR) est refusée côté serveur");

  await reset();
  const liv = await fireAll(livreur);
  assert.equal(await state(), "UNPAID", "LIVREUR : jamais encaissé via la page de détail");
  assert.ok(liv.every((c) => c === 307), `LIVREUR redirigé avant la page : ${liv.join(",")}`);

  await reset();
  const anon = await fireAll(undefined);
  assert.equal(await state(), "UNPAID", "anonyme : rien");
  assert.ok(anon.every((c) => c === 307), `anonyme redirigé : ${anon.join(",")}`);

  // Une action ne s'exécute pas depuis une autre page (pas d'appel détourné depuis une page autorisée au livreur)
  await reset();
  for (const a of actionIds) {
    const form = new FormData();
    form.set(`$ACTION_ID_${a}`, "");
    form.set("orderId", String(order));
    await http("/admin/tournee", { method: "POST", cookie: livreur, form });
  }
  assert.equal(await state(), "UNPAID", "appel détourné depuis /admin/tournee : sans effet");
});

// ─────────────────────────────────────────────────────────────────────────────
// 6. Suivi public, jetons et factures
// ─────────────────────────────────────────────────────────────────────────────
test("suivi par téléphone : bon numéro OK (nom masqué, sans facture), faux numéro = commande inexistante", async () => {
  const id = await insertOrder({ phone: "+216 22 345 678", status: "DELIVERED", paid: true, name: "Ahmed Ben Ali" });
  const ok = await http(`/api/orders/${id}/track?p=5678`);
  assert.equal(ok.status, 200);
  const j = await ok.json();
  assert.equal(j.customerName, "A***", "nom masqué");
  assert.equal(j.canPrintInvoice, false, "jamais de facture via le simple téléphone");
  assert.equal(JSON.stringify(j).includes("accessToken"), false);
  assert.equal(JSON.stringify(j).includes("22345678"), false, "téléphone absent de la réponse");

  const wrong = await http(`/api/orders/${id}/track?p=0000`);
  const missing = await http(`/api/orders/999999/track?p=0000`);
  assert.equal(wrong.status, 404);
  assert.equal(missing.status, 404);
  assert.equal(await wrong.text(), await missing.text(), "mêmes réponses : pas d'énumération");
});

test("attaque par 10 000 combinaisons répartie sur plusieurs adresses : bloquée au bout de 5 essais par commande", async () => {
  const id = await insertOrder({ phone: "22987654", status: "PENDING" });
  const codes = ["0001", "0002", "0003", "0004", "0005", "0006", "0007", "0008"];
  const statuses: number[] = [];
  for (const c of codes) statuses.push((await http(`/api/orders/${id}/track?p=${c}`, { ip: freshIp() })).status);
  assert.ok(statuses.slice(0, 5).every((s) => s === 404));
  assert.ok(statuses.slice(5).every((s) => s === 429), `statuts observés : ${statuses.join(",")}`);
  // Même avec la bonne valeur, depuis une nouvelle adresse : bloqué (la commande est verrouillée pour ce mode)
  assert.equal((await http(`/api/orders/${id}/track?p=7654`, { ip: freshIp() })).status, 429);
});

test("rafale parallèle sur le suivi : jamais plus de 5 essais par commande", async () => {
  const id = await insertOrder({ phone: "22123400", status: "PENDING" });
  const results = await Promise.all(
    Array.from({ length: 30 }, (_, i) => http(`/api/orders/${id}/track?p=${String(i).padStart(4, "0")}`, { ip: freshIp() }))
  );
  const passed = results.filter((r) => r.status === 404).length;
  assert.ok(passed <= 5, `au plus 5 essais doivent être évalués, observé : ${passed}`);
});

test("création de commande : jeton aléatoire renvoyé ; suivi complet et facture par jeton ; refus sinon", async () => {
  const create = await http("/api/orders", {
    json: {
      customerName: "Sami Test", customerPhone: "+216 55 111 222", customerCity: "Tunis",
      customerAddress: "12 avenue de test, Tunis", items: [{ productId, quantity: 1 }],
    },
  });
  assert.equal(create.status, 201);
  const { orderId, trackingToken } = await create.json();
  assert.match(trackingToken, /^[A-Za-z0-9_-]{32}$/);

  const full = await http(`/api/track/${trackingToken}`);
  assert.equal(full.status, 200);
  const fj = await full.json();
  assert.equal(fj.customerName, "Sami Test");
  assert.equal(fj.canPrintInvoice, false, "commande non payée : pas de facture");

  // Rend la commande facturable, puis teste la facture avec/ sans jeton
  await sql`UPDATE orders SET status = 'DELIVERED', payment_status = 'FULLY_PAID' WHERE id = ${orderId}`;
  const inv = await http(`/suivi/${orderId}/facture?t=${trackingToken}`);
  assert.equal(inv.status, 200);
  assert.ok((await inv.text()).includes("Sami Test"));

  assert.equal((await http(`/suivi/${orderId}/facture?t=${"A".repeat(32)}`)).status, 404, "mauvais jeton");
  assert.equal((await http(`/suivi/${orderId}/facture?p=1222`)).status, 404, "ancien accès par téléphone refusé");
  assert.equal((await http(`/suivi/${orderId}/facture`)).status, 404, "sans jeton");
  assert.equal((await http(`/api/track/abc`)).status, 404, "jeton de forme invalide");
  assert.equal((await http(`/api/track/${"B".repeat(32)}`)).status, 404, "jeton inexistant");
});

test("le jeton d'une commande ne donne pas accès à une autre commande", async () => {
  const t1 = "T1".padEnd(32, "x");
  const t2 = "T2".padEnd(32, "y");
  const a = await insertOrder({ phone: "22000001", status: "DELIVERED", paid: true, name: "Client A", token: t1 });
  const b = await insertOrder({ phone: "22000002", status: "DELIVERED", paid: true, name: "Client B", token: t2 });
  assert.equal((await http(`/suivi/${a}/facture?t=${t1}`)).status, 200);
  assert.equal((await http(`/suivi/${b}/facture?t=${t1}`)).status, 404);
});

test("limitation de création de commandes par adresse : 429 au-delà de 10 en 15 minutes", async () => {
  const ip = freshIp();
  const mk = () => http("/api/orders", {
    ip,
    json: { customerName: "Spam Test", customerPhone: "22000099", customerCity: "Tunis",
            customerAddress: "adresse de test 123", items: [{ productId, quantity: 1 }] },
  });
  const codes: number[] = [];
  for (let i = 0; i < 12; i++) codes.push((await mk()).status);
  assert.ok(codes.slice(0, 10).every((c) => c === 201 || c === 403), `10 premières : ${codes.join(",")}`);
  assert.deepEqual(codes.slice(10), [429, 429]);
});

test("envoi de fichier : refusé sans session et pour un livreur ; extension forcée depuis le type MIME", async () => {
  const mkForm = () => { const f = new FormData(); f.append("file", new Blob(["x"], { type: "image/png" }), "evil.html"); return f; };
  assert.equal((await http("/api/upload", { form: mkForm() })).status, 401);
  const liv = (await login("livreur1@test.tn", PW)).cookie;
  assert.equal((await http("/api/upload", { form: mkForm(), cookie: liv })).status, 401);
  const adm = (await login("admin@test.tn", PW)).cookie;
  const ok = await http("/api/upload", { form: mkForm(), cookie: adm });
  assert.equal(ok.status, 200);
  const { url } = await ok.json();
  assert.ok(String(url).endsWith(".png"), `extension attendue .png, obtenue : ${url}`);
});
