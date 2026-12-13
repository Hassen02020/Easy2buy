/**
 * Tests navigateur (Chromium mobile, Playwright) de l'interface « avance de 20 % » : parcours mobile, FR/AR et RTL,
 * états d'erreur, double soumission, accessibilité essentielle MESURÉE, non-confirmation sans paiement vérifié.
 *
 * Exécution : npm run test:advance-ui:browser
 * Prérequis : `playwright` résolu via NODE_PATH (installé dans l'environnement, non ajouté au dépôt), serveur `next dev`
 * local (voir tests/advance-ui.http.test.ts), TEST_DATABASE_URL locale, PAYMENT_SIMULATION_SECRET identique au serveur.
 * Variables facultatives : SHOTS_DIR (captures d'écran), BASE_LEGACY (serveur sans avance, test de non-régression).
 * Refuse de tourner si la base n'est pas locale. Vide les tables de la base de test.
 */
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { createRequire } from "node:module";
import fs from "node:fs";
import postgres from "postgres";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const BASE = process.env.BASE_URL ?? "http://localhost:3101";
const LEGACY = process.env.BASE_LEGACY ?? "";
const DB_URL = process.env.TEST_DATABASE_URL ?? "";
const SIM = process.env.PAYMENT_SIMULATION_SECRET ?? "";
const SHOTS = process.env.SHOTS_DIR ?? "";
const host = (() => { try { return new URL(DB_URL).hostname; } catch { return ""; } })();
if (!["127.0.0.1", "localhost", "::1"].includes(host)) throw new Error("REFUS : TEST_DATABASE_URL doit être LOCALE.");
if (SIM.length < 16) throw new Error("PAYMENT_SIMULATION_SECRET requis");
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });

const sql = postgres(DB_URL, { max: 2, ssl: "require", onnotice: () => {} });
let browser;
let productId = 0;
let ipN = 0;

const MOBILE = { viewport: { width: 375, height: 667 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, locale: "fr-TN", reducedMotion: "reduce" };

before(async () => {
  browser = await chromium.launch();
  await sql`TRUNCATE refunds, payment_events, payment_transactions, order_items, workflow_events, audit_log, orders, customer_gifts, referrals, customer_profiles, auth_attempts, staff, products RESTART IDENTITY CASCADE`;
  const [p] = await sql`INSERT INTO products (slug,name,price,purchase_price,category,stock,active) VALUES ('pack-59','Pack Cuisine 59,90',59.90,25,'interieur',500,true) RETURNING id`;
  productId = p.id;
});
after(async () => { await browser?.close(); await sql.end(); });

// ── Aides ─────────────────────────────────────────────────────────────────
async function ctx(lang, opts = {}) {
  const context = await browser.newContext({ ...MOBILE, ...opts, extraHTTPHeaders: { "x-vercel-forwarded-for": `10.20.${Math.floor(ipN / 250)}.${(ipN++ % 250) + 1}` } });
  await context.addInitScript(([l, pid]) => {
    localStorage.setItem("easy2buy_lang", l);
    localStorage.setItem("jardin-cart", JSON.stringify({ state: { items: [{ id: String(pid), name: "Pack Cuisine 59,90", price: 59.9, image: "", quantity: 1 }], isOpen: false }, version: 0 }));
  }, [lang, productId]);
  return context;
}
// Capture : le bloc demandé (lisible) ; pleine page seulement pour les pages courtes (/commande/...)
async function shot(page, name, selector) {
  if (!SHOTS) return;
  // Pour des captures lisibles : l'en-tête et la barre fixes du site existant, et le badge de l'outil de développement
  // de Next.js, recouvriraient le bloc photographié. (Les tests de comportement, eux, se font sans ce masquage.)
  await page.addStyleTag({ content: ".fixed, nextjs-portal { display: none !important } header.sticky, .sticky { position: static !important } html, body { overflow-x: hidden !important; max-width: 100vw }" });
  // le débordement horizontal préexistant de la page d'accueil (≈95 px) décalait le cadrage en RTL
  await page.evaluate(() => window.scrollTo(0, 0));
  if (selector) {
    // recadrage en coordonnées de page : évite les artefacts de défilement des captures d'éléments très hauts
    const r = await page.locator(selector).first().evaluate((e) => { const b = e.getBoundingClientRect(); return { x: Math.max(0, b.left + scrollX), y: b.top + scrollY, w: b.width, h: b.height }; });
    await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true, clip: { x: r.x, y: r.y, width: r.w, height: r.h } });
  }
  else await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
}
const STEP = '[data-testid="advance-step"]';

async function toPaymentStep(page, base = BASE) {
  await page.goto(base + "/", { waitUntil: "domcontentloaded" });
  await page.locator("#field-name").waitFor({ timeout: 60_000 });
  // Observé : avec l'arabe mémorisé, le formulaire est recréé une fois dans les ~300 ms qui suivent son apparition
  // (changement de langue après hydratation). On attend ce délai puis on vérifie que la saisie a bien été conservée.
  await page.waitForTimeout(600);
  for (let i = 0; i < 3; i++) {
    await page.locator("#field-name").fill("Sami Test");
    await page.locator("#field-phone").fill("+216 55 111 222");
    await page.locator("#field-city").fill("Tunis");
    await page.waitForTimeout(250);
    if ((await page.locator("#field-name").inputValue()) === "Sami Test") break;
  }
  // Le clic peut précéder l'hydratation React (serveur de développement) : on le répète tant que l'étape 2 n'est pas affichée.
  const step2 = page.locator('[data-testid="advance-step"], [data-testid="no-method"]').or(page.getByText("Mode de paiement"));
  for (let i = 0; i < 4; i++) {
    await page.getByRole("button", { name: /Choisir le paiement/ }).click();
    if (await step2.first().waitFor({ timeout: 4000 }).then(() => true).catch(() => false)) return;
  }
}

const webhookBody = (o) => {
  const raw = JSON.stringify(o);
  return { raw, sig: createHmac("sha256", SIM).update(raw).digest("hex") };
};
async function sendWebhook(request, evt) {
  const { raw, sig } = webhookBody(evt);
  return request.post(BASE + "/api/payments/webhook/simulation", { data: raw, headers: { "content-type": "application/json", "x-simulation-signature": sig } });
}
async function quoteFor(request, city = "Tunis") {
  const r = await request.post(BASE + "/api/checkout/quote", { data: { items: [{ productId, quantity: 1 }], city } });
  return r.json();
}
const fmtFr = (m) => {
  const w = Math.floor(m / 1000), milli = m % 1000;
  return `${w},${milli % 10 === 0 ? String(milli / 10).padStart(2, "0") : String(milli).padStart(3, "0")}`;
};
const bodyText = async (page) => (await page.locator("body").innerText()).replace(/[⁨⁩‎‏]/g, "");

// Contraste WCAG calculé sur les couleurs réellement rendues
async function contrastFailures(page, rootSel = "body") {
  return page.evaluate((rootSel) => {
    const parse = (c) => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const [r, g, b, a = 1] = m[1].split(",").map(Number); return { r, g, b, a }; };
    const lum = ({ r, g, b }) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
    const bgOf = (el) => { for (let e = el; e; e = e.parentElement) { const c = parse(getComputedStyle(e).backgroundColor); if (c && c.a > 0.95) return c; } return { r: 255, g: 255, b: 255, a: 1 }; };
    const out = [];
    const walker = document.createTreeWalker(document.querySelector(rootSel), NodeFilter.SHOW_TEXT);
    const seen = new Set();
    while (walker.nextNode()) {
      const n = walker.currentNode;
      if (!n.textContent.trim()) continue;
      const el = n.parentElement;
      if (!el || seen.has(el)) continue;
      seen.add(el);
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      if (cs.visibility === "hidden" || cs.display === "none" || r.width === 0 || r.height === 0) continue;
      if (el.closest(".sr-only")) continue;
      const fg = parse(cs.color); const bg = bgOf(el);
      if (!fg) continue;
      const L1 = lum(fg), L2 = lum(bg);
      const ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
      const size = parseFloat(cs.fontSize); const bold = parseInt(cs.fontWeight, 10) >= 700;
      const need = size >= 24 || (size >= 18.66 && bold) ? 3 : 4.5;
      if (el.closest("button:disabled")) continue;
      if (ratio < need) out.push({ text: n.textContent.trim().slice(0, 40), ratio: Math.round(ratio * 100) / 100, need, color: cs.color, bg: `rgb(${bg.r},${bg.g},${bg.b})` });
    }
    return out;
  }, rootSel);
}

async function a11yBasics(page, lang, { requireMain = true, checkOverflow = true } = {}) {
  const info = await page.evaluate(() => {
    const vis = (e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none"; };
    const nameOf = (e) => {
      const al = e.getAttribute("aria-label"); if (al) return al.trim();
      const lb = e.getAttribute("aria-labelledby"); if (lb) return lb.split(" ").map((i) => document.getElementById(i)?.textContent ?? "").join(" ").trim();
      if (e.labels && e.labels.length) return [...e.labels].map((l) => l.textContent).join(" ").trim();
      return (e.textContent ?? "").trim();
    };
    const unnamed = [], small = [];
    for (const e of document.querySelectorAll("button, a[href], input:not([type=hidden]), select, textarea, [role=radio], [role=combobox]")) {
      if (!vis(e) || e.closest(".sr-only")) continue;
      if (!nameOf(e)) unnamed.push(e.outerHTML.slice(0, 90));
      const r = e.getBoundingClientRect();
      // le champ radio est enveloppé par un <label> de grande taille : on mesure la zone cliquable réelle
      const hit = e.type === "radio" ? (e.closest("label") ?? e).getBoundingClientRect() : r;
      if (e.tagName !== "A" || !e.closest("p")) { if (hit.width < 44 || hit.height < 44) small.push({ el: e.outerHTML.slice(0, 70), w: Math.round(hit.width), h: Math.round(hit.height) }); }
    }
    return {
      lang: document.documentElement.lang, dir: document.documentElement.dir,
      mains: document.querySelectorAll("main").length, h1: document.querySelectorAll("h1").length,
      imagesNoAlt: [...document.images].filter((i) => !i.hasAttribute("alt")).length,
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      unnamed, small,
    };
  });
  assert.equal(info.lang, lang, "html lang");
  assert.equal(info.dir, lang === "ar" ? "rtl" : "ltr", "html dir");
  if (requireMain) assert.equal(info.mains, 1, "un seul <main>");
  assert.equal(info.imagesNoAlt, 0, "images sans alt");
  assert.deepEqual(info.unnamed, [], "éléments interactifs sans nom accessible");
  if (checkOverflow) assert.ok(info.overflow <= 0, `défilement horizontal de ${info.overflow}px`);
  return info;
}

async function seedOrder({ token, status, deadline = null, txs = [], refunds = [], qty = 1 }) {
  const [o] = await sql`INSERT INTO orders (customer_name, customer_phone, customer_city, customer_address, subtotal, delivery_fee, total, status, payment_model, advance_required, advance_deadline_at, payment_method, payment_status, remaining_amount, access_token)
    VALUES ('Client','22000000','Tunis','adresse de test 1', 100, 8, 108, ${status}, 'ADVANCE_20', 20, ${deadline}, 'ONLINE', 'UNPAID', 108, ${token}) RETURNING id`;
  await sql`INSERT INTO order_items (order_id, product_id, product_name, unit_price, quantity, line_total) VALUES (${o.id}, ${productId}, 'Pack Cuisine 59,90', 100, ${qty}, 100)`;
  let i = 0;
  for (const t of txs) {
    const [row] = await sql`INSERT INTO payment_transactions (order_id,kind,provider_code,status,amount_millimes,refunded_millimes,idempotency_key,provider_reference,paid_at)
      VALUES (${o.id},'ADVANCE','simulation',${t.status},20000,${t.refunded ?? 0},${`b-${token}-${i}`},${`bref-${token}-${i++}`},${["paid", "partially_refunded", "refunded"].includes(t.status) ? new Date() : null}) RETURNING id`;
    for (const r of refunds) await sql`INSERT INTO refunds (transaction_id, order_id, amount_millimes, reason, status, idempotency_key) VALUES (${row.id}, ${o.id}, ${r.amount}, 't', ${r.status}, ${`brf-${token}-${r.status}-${i}`})`;
  }
  return o.id;
}
const T = (s) => (s + "x".repeat(32)).slice(0, 32);

// ═════════════════════════════════════════════════════════════════════════
test("mobile FR : étape de paiement — récapitulatif, avance de 20 %, explication, moyens de paiement réels", async () => {
  const context = await ctx("fr");
  const page = await context.newPage();
  await toPaymentStep(page);
  await page.locator('[data-testid="advance-step"]').waitFor();
  await page.locator('[data-testid="breakdown"]').waitFor();

  const q = await quoteFor(context.request);
  assert.equal(q.advanceMillimes, 11_980);
  const t = await bodyText(page);
  assert.match(t, new RegExp(`Sous-total produits\\s*${fmtFr(q.productsSubtotalMillimes)} DT`));
  assert.match(t, new RegExp(`Frais de livraison\\s*${fmtFr(q.deliveryFeeMillimes)} DT`));
  assert.match(t, new RegExp(`Total de la commande\\s*${fmtFr(q.totalMillimes)} DT`));
  assert.match(await page.locator('[data-testid="breakdown-advance"]').innerText(), new RegExp(fmtFr(q.advanceMillimes)));
  assert.match(await page.locator('[data-testid="breakdown-due"]').innerText(), new RegExp(fmtFr(q.dueAtDeliveryMillimes)));
  assert.match(t, /20 % du montant des produits après remises/);
  assert.match(t, /vérification par notre serveur/);
  assert.match(t, new RegExp(`exactement ${fmtFr(q.dueAtDeliveryMillimes)} DT`));
  assert.equal(await page.locator('[data-testid="explainer"] li').count(), 4);

  // moyens réels uniquement : le simulateur local est le seul déclaré par /api/payments/methods
  const methods = await (await context.request.get(BASE + "/api/payments/methods")).json();
  assert.deepEqual(methods.providers.map((p) => p.code), ["simulation"]);
  assert.equal(await page.locator('[data-testid="method-picker"] input[type=radio]').count(), methods.providers.length);
  for (const fake of ["D17", "Flouci", "Konnect", "IZI", "ClicToPay", "Paymee"]) assert.ok(!t.includes(fake), `${fake} ne doit pas être proposé`);
  // pas de saisie manuelle de montant ni de référence
  assert.equal(await page.locator('[data-testid="advance-step"] input[type=number], [data-testid="advance-step"] input[type=text]').count(), 0);
  await shot(page, "01-mobile-fr-paiement-avance", STEP);
  await context.close();
});

test("mobile AR : RTL réel (dir, sens de lecture, alignement), textes arabes, montants isolés", async () => {
  const context = await ctx("ar");
  const page = await context.newPage();
  await toPaymentStep(page);
  await page.locator('[data-testid="breakdown"]').waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.dir), "rtl", "dir=rtl dès le chargement");
  assert.equal(await page.evaluate(() => document.documentElement.lang), "ar");
  const t = await bodyText(page);
  assert.match(t, /ملخص الطلبية/);
  assert.match(t, /عربون 20٪/);
  assert.match(t, /د\.ت/);
  assert.ok(!/DT\b/.test(await page.locator('[data-testid="advance-step"]').innerText()), "unité arabe dans l'étape de paiement");

  // Géométrie : en RTL le libellé est à DROITE et le montant à GAUCHE de la même ligne
  const geo = await page.evaluate(() => {
    const dl = document.querySelector('[data-testid="breakdown"] dl');
    const row = dl.querySelector("div");
    const dt = row.querySelector("dt").getBoundingClientRect();
    const dd = row.querySelector("dd").getBoundingClientRect();
    return { dtRight: dt.right, ddRight: dd.right, dtLeft: dt.left, ddLeft: dd.left, dir: getComputedStyle(dl).direction };
  });
  assert.equal(geo.dir, "rtl");
  assert.ok(geo.dtLeft > geo.ddLeft, `libellé à droite du montant (dt.left=${geo.dtLeft}, dd.left=${geo.ddLeft})`);

  // La flèche « retour » est inversée en RTL
  const rot = await page.evaluate(() => { const s = document.querySelector('[aria-label="رجوع"] svg'); return s ? getComputedStyle(s).transform : null; });
  assert.ok(rot && rot !== "none", "chevron retour pivoté en RTL");
  await shot(page, "02-mobile-ar-rtl-paiement-avance", STEP);
  await context.close();
});

test("persistance de la langue : l'arabe choisi est restauré en RTL au rechargement", async () => {
  const context = await browser.newContext({ ...MOBILE }); // pas de script d'initialisation : on teste la vraie persistance
  const page = await context.newPage();
  await page.goto(BASE + "/commande/" + T("inconnu"), { waitUntil: "domcontentloaded" });
  // le clic peut précéder l'hydratation : on le répète jusqu'à ce que le sens d'écriture change
  for (let i = 0; i < 4; i++) {
    await page.getByRole("button", { name: "العربية" }).click();
    if (await page.waitForFunction(() => document.documentElement.dir === "rtl", null, { timeout: 2000 }).then(() => true).catch(() => false)) break;
  }
  assert.equal(await page.evaluate(() => document.documentElement.dir), "rtl");
  assert.equal(await page.evaluate(() => localStorage.getItem("easy2buy_lang")), "ar", "la langue est mémorisée");
  await page.reload({ waitUntil: "commit" });
  // dir=rtl est posé par le script d'en-tête, AVANT l'hydratation : mesuré dès le premier document
  await page.waitForFunction(() => document.documentElement.dir === "rtl", null, { timeout: 5000 });
  await page.locator("main").waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.dir), "rtl", "RTL restauré sans clic");
  await page.getByRole("button", { name: "Français" }).click();
  assert.equal(await page.evaluate(() => document.documentElement.dir), "ltr");
  await context.close();
});

test("parcours complet : soumission → page de suivi « avance en attente » (jamais un succès) → notification serveur → confirmation", async () => {
  const context = await ctx("fr");
  const page = await context.newPage();
  const posts = [];
  page.on("request", (r) => { if (r.method() === "POST" && r.url().endsWith("/api/orders")) posts.push(r.postData()); });
  await toPaymentStep(page);
  await page.locator('[data-testid="pay-button"]').waitFor();
  // un seul moyen disponible : il est présélectionné et visible ; le client voit le montant avant de payer
  assert.ok(await page.locator('[data-testid="method-picker"] input[type=radio]').first().isChecked(), "moyen unique présélectionné");
  await page.locator('[data-testid="method-picker"] label').first().click();
  const q = await quoteFor(context.request);
  assert.match((await page.locator('[data-testid="pay-button"]').innerText()).replace(/[\u2068\u2069]/g, ""), new RegExp(`Payer l'avance de ${fmtFr(q.advanceMillimes)} DT`));
  await page.locator('[data-testid="pay-button"]').click();

  await page.waitForURL(/\/commande\/[A-Za-z0-9_-]{32}/, { timeout: 30_000 });
  // le navigateur n'a envoyé AUCUN montant
  const sent = JSON.parse(posts[0]);
  assert.deepEqual(Object.keys(sent).sort(), ["advanceProvider", "customerAddress", "customerCity", "customerName", "customerPhone", "items", "notes"].filter((k) => k in sent).sort());
  for (const k of ["total", "advance", "advanceAmount", "amount", "price", "subtotal", "deliveryFee", "paymentRef", "paymentMethod"]) assert.ok(!(k in sent), `le navigateur ne doit pas envoyer « ${k} »`);

  await page.locator('[data-testid="status-panel"]').waitFor();
  assert.equal(await page.locator('[data-testid="status-panel"]').getAttribute("data-state"), "awaiting");
  assert.equal(await page.locator('[data-tone="success"]').count(), 0, "aucun message de succès avant vérification serveur");
  assert.match(await bodyText(page), /Avance en attente/);
  await shot(page, "03-mobile-fr-avance-en-attente");

  const token = page.url().split("/commande/")[1].split("?")[0];
  const [order] = await sql`SELECT id, status, advance_amount FROM orders WHERE access_token = ${token}`;
  assert.equal(order.status, "AWAITING_ADVANCE");
  assert.equal(order.advance_amount, "0.000");
  const [txn] = await sql`SELECT provider_reference FROM payment_transactions WHERE order_id = ${order.id}`;

  // notification falsifiée : la page ne bascule pas
  await context.request.post(BASE + "/api/payments/webhook/simulation", { data: JSON.stringify({ eventId: "bf1", type: "payment.succeeded", providerReference: txn.provider_reference, amountMillimes: 11980, currency: "TND" }), headers: { "content-type": "application/json", "x-simulation-signature": "deadbeef" } });
  await page.waitForTimeout(500);
  assert.equal(await page.locator('[data-testid="status-panel"]').getAttribute("data-state"), "awaiting");

  // notification authentique : la page se met à jour d'elle-même (interrogation du serveur)
  const ok = await sendWebhook(context.request, { eventId: "bf2", type: "payment.succeeded", providerReference: txn.provider_reference, amountMillimes: 11980, currency: "TND" });
  assert.equal((await ok.json()).outcome, "applied");
  await page.locator('[data-testid="status-panel"][data-state="confirmed"]').waitFor({ timeout: 15_000 });
  const t = await bodyText(page);
  assert.match(t, /Paiement vérifié : commande confirmée/);
  assert.match(t, new RegExp(`Numéro de commande\\s*#${order.id}`));
  assert.equal((await page.locator('[data-testid="d-advance"]').innerText()).replace(/[⁨⁩]/g, ""), `${fmtFr(11_980)} DT`);
  assert.equal((await page.locator('[data-testid="d-delivery"]').innerText()).replace(/[⁨⁩]/g, ""), `${fmtFr(q.deliveryFeeMillimes)} DT`);
  assert.equal((await page.locator('[data-testid="d-hand"]').innerText()).replace(/[⁨⁩]/g, ""), `${fmtFr(q.dueAtDeliveryMillimes)} DT`);
  assert.equal((await page.locator('[data-testid="d-balance"]').innerText()).replace(/[⁨⁩]/g, ""), `${fmtFr(q.productsSubtotalMillimes - 11_980)} DT`);
  assert.match(t, /Notre équipe prépare votre commande/);
  await shot(page, "04-mobile-fr-commande-confirmee");
  await context.close();
});

test("retour du prestataire avec de faux paramètres « succès » : aucune confirmation, avertissement affiché", async () => {
  const token = T("retourfaux");
  await seedOrder({ token, status: "AWAITING_ADVANCE", deadline: new Date(Date.now() + 600_000), txs: [{ status: "pending" }] });
  const context = await ctx("fr");
  const page = await context.newPage();
  await page.goto(`${BASE}/commande/${token}?status=success&payment=paid&paid=true&payment_status=completed`, { waitUntil: "domcontentloaded" });
  await page.locator('[data-testid="status-panel"]').waitFor();
  assert.equal(await page.locator('[data-testid="status-panel"]').getAttribute("data-state"), "awaiting");
  assert.equal(await page.locator('[data-tone="success"]').count(), 0);
  assert.match(await page.locator('[data-testid="return-notice"]').innerText(), /ne se confirme|n'est confirmée qu'après vérification/);
  await shot(page, "05-mobile-fr-retour-prestataire-non-prouve");
  await context.close();
});

// ═════════════════════════════════════════════════════════════════════════
const STATES = [
  { name: "awaiting", tone: "info", pay: true, args: { status: "AWAITING_ADVANCE", deadline: new Date(Date.now() + 600_000), txs: [{ status: "pending" }] } },
  { name: "processing", tone: "info", pay: false, args: { status: "AWAITING_ADVANCE", deadline: new Date(Date.now() + 600_000), txs: [{ status: "processing" }] } },
  { name: "confirmed", tone: "success", pay: false, args: { status: "CONFIRMED", txs: [{ status: "paid" }] } },
  { name: "failed", tone: "danger", pay: true, args: { status: "AWAITING_ADVANCE", deadline: new Date(Date.now() + 600_000), txs: [{ status: "failed" }] } },
  { name: "expired", tone: "warning", pay: false, args: { status: "AWAITING_ADVANCE", deadline: new Date(Date.now() - 600_000), txs: [{ status: "pending" }] } },
  { name: "cancelled", tone: "warning", pay: false, args: { status: "CANCELLED", txs: [{ status: "cancelled" }] } },
  { name: "refund_pending", tone: "info", pay: false, args: { status: "CANCELLED", txs: [{ status: "paid" }], refunds: [{ status: "pending", amount: 20000 }] } },
  { name: "partially_refunded", tone: "info", pay: false, args: { status: "CANCELLED", txs: [{ status: "partially_refunded", refunded: 5000 }], refunds: [{ status: "succeeded", amount: 5000 }] } },
  { name: "refunded", tone: "success", pay: false, args: { status: "CANCELLED", txs: [{ status: "refunded", refunded: 20000 }], refunds: [{ status: "succeeded", amount: 20000 }] } },
];

for (const lang of ["fr", "ar"]) {
  for (const s of STATES) {
    test(`état « ${s.name} » (${lang}) : affichage, ton, bouton de paiement, accessibilité mesurée`, async () => {
      const token = T(`${s.name}${lang}`);
      await seedOrder({ token, ...s.args });
      const context = await ctx(lang);
      const page = await context.newPage();
      await page.goto(`${BASE}/commande/${token}`, { waitUntil: "domcontentloaded" });
      await page.locator('[data-testid="status-panel"]').waitFor({ timeout: 30_000 });
      assert.equal(await page.locator('[data-testid="status-panel"]').getAttribute("data-state"), s.name);
      assert.equal(await page.locator('[data-testid="payment-state"]').getAttribute("data-tone"), s.tone);
      assert.equal(await page.locator('[data-testid="pay-button"]').count(), s.pay ? 1 : 0, "bouton de paiement uniquement quand un nouveau paiement a un sens");
      // succès autorisé seulement pour les états « confirmed » et « refunded »
      const successes = await page.locator('[data-tone="success"]').count();
      assert.equal(successes > 0, s.tone === "success");
      const info = await a11yBasics(page, lang);
      assert.equal(info.h1, 1, "un titre de page h1");
      const fails = await contrastFailures(page);
      assert.deepEqual(fails, [], `contraste insuffisant : ${JSON.stringify(fails)}`);
      assert.deepEqual(info.small, [], `cibles tactiles < 44 px : ${JSON.stringify(info.small)}`);
      // les messages sont annoncés : alert pour l'erreur, status sinon
      const role = await page.locator('[data-testid="payment-state"]').getAttribute("role");
      assert.equal(role, s.tone === "danger" ? "alert" : "status");
      if (["awaiting", "confirmed", "failed", "expired", "refunded"].includes(s.name) || lang === "ar") await shot(page, `06-${lang}-etat-${s.name}`);
      await context.close();
    });
  }
}

// ═════════════════════════════════════════════════════════════════════════
test("accessibilité de l'étape de paiement (FR et AR) : noms, cibles, contraste, clavier, focus visible, sans débordement", async () => {
  for (const lang of ["fr", "ar"]) {
    const context = await ctx(lang);
    const page = await context.newPage();
    await toPaymentStep(page);
    await page.locator('[data-testid="breakdown"]').waitFor({ timeout: 20_000 }).catch(async (e) => {
      const ids = await page.evaluate(() => [...document.querySelectorAll("[data-testid]")].map((x) => x.dataset.testid));
      throw new Error(`${lang} : étape de paiement absente — testids=${JSON.stringify(ids)} url=${page.url()} texte=${(await page.locator("body").innerText()).slice(0, 300).replace(/\n/g, " | ")} — ${e.message.split("\n")[0]}`);
    });
    const scope = '[data-testid="advance-step"]';
    // noms accessibles et cibles tactiles restreints à l'étape de paiement
    const res = await page.evaluate((sel) => {
      const root = document.querySelector(sel);
      const out = { unnamed: [], small: [] };
      for (const e of root.querySelectorAll("button, input, a[href]")) {
        const name = e.getAttribute("aria-label") || (e.labels && [...e.labels].map((l) => l.textContent).join("")) || e.textContent;
        if (!name || !name.trim()) out.unnamed.push(e.outerHTML.slice(0, 80));
        const box = (e.type === "radio" ? e.closest("label") : e).getBoundingClientRect();
        if (box.width < 44 || box.height < 44) out.small.push({ el: e.outerHTML.slice(0, 60), w: Math.round(box.width), h: Math.round(box.height) });
      }
      return out;
    }, scope);
    assert.deepEqual(res.unnamed, [], `${lang} : éléments sans nom`);
    assert.deepEqual(res.small, [], `${lang} : cibles trop petites`);

    // contraste, restreint à l'étape (la page d'accueil existante a ses propres écarts, hors périmètre)
    const mine = await contrastFailures(page, scope);
    assert.deepEqual(mine, [], `${lang} : contraste dans l'étape : ${JSON.stringify(mine)}`);

    // clavier : le groupe radio est atteignable et activable, le focus est visible
    await page.locator('[data-testid="method-picker"] input[type=radio]').first().focus();
    const focusStyle = await page.evaluate(() => { const l = document.activeElement.closest("label"); const s = getComputedStyle(l); const a = getComputedStyle(document.activeElement); return { lw: s.outlineWidth, ls: s.outlineStyle, aw: a.outlineWidth, as: a.outlineStyle }; });
    assert.ok(parseFloat(focusStyle.lw) > 0 || parseFloat(focusStyle.aw) > 0, `focus visible (${JSON.stringify(focusStyle)})`);
    await page.keyboard.press("Space");
    assert.ok(await page.locator('[data-testid="method-picker"] input[type=radio]').first().isChecked(), "sélection au clavier");
    assert.ok(!(await page.locator('[data-testid="pay-button"]').isDisabled()), "bouton actif après choix");
    await context.close();
  }
});

test("lien d'évitement et ordre de tabulation sur la page de suivi", async () => {
  const token = T("clavier");
  await seedOrder({ token, status: "AWAITING_ADVANCE", deadline: new Date(Date.now() + 600_000), txs: [{ status: "pending" }] });
  const context = await ctx("fr");
  const page = await context.newPage();
  await page.goto(`${BASE}/commande/${token}`, { waitUntil: "domcontentloaded" });
  await page.locator('[data-testid="status-panel"]').waitFor();
  await page.keyboard.press("Tab");
  assert.match(await page.evaluate(() => document.activeElement.textContent), /Aller au contenu/, "1re tabulation : lien d'évitement");
  await page.keyboard.press("Enter");
  assert.equal(await page.evaluate(() => document.activeElement.id), "contenu", "le focus passe au contenu principal");
  await context.close();
});

test("reflux : aucun défilement horizontal à 320 px, ni à 200 % de taille de texte (FR et AR)", async () => {
  const token = T("zoom");
  await seedOrder({ token, status: "AWAITING_ADVANCE", deadline: new Date(Date.now() + 600_000), txs: [{ status: "pending" }], qty: 3 });
  const measure = (page) => page.evaluate(() => {
    const W = document.documentElement.clientWidth;
    return {
      over: document.documentElement.scrollWidth - W,
      culprits: [...document.querySelectorAll("body *")].filter((e) => e.getBoundingClientRect().right > W + 1 || e.getBoundingClientRect().left < -1)
        .slice(0, 6).map((e) => `${e.tagName}.${String(e.className).slice(0, 50)} right=${Math.round(e.getBoundingClientRect().right)} W=${W}`),
    };
  });
  for (const lang of ["fr", "ar"]) {
    for (const [w, zoom] of [[320, false], [375, true]]) {
      const context = await ctx(lang, { viewport: { width: w, height: 568 } });
      const page = await context.newPage();
      await page.goto(`${BASE}/commande/${token}`, { waitUntil: "domcontentloaded" });
      await page.locator('[data-testid="status-panel"]').waitFor();
      if (zoom) await page.addStyleTag({ content: "html { font-size: 200% !important; }" });
      const m = await measure(page);
      assert.ok(m.over <= 1, `${lang} ${w}px zoom=${zoom} : débordement de ${m.over}px — ${JSON.stringify(m.culprits)}`);
      await context.close();
    }
  }
});

// ═════════════════════════════════════════════════════════════════════════
test("états d'erreur : devis en échec (500, stock, réseau) avec nouvel essai, jamais de bouton de paiement actif", async () => {
  for (const [label, handler, expected] of [
    ["500", (route) => route.fulfill({ status: 500, body: "{}" }), /Impossible de calculer/],
    ["stock", (route) => route.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ code: "UNAVAILABLE", unavailable: [1] }) }), /ne sont plus disponibles/],
    ["réseau", (route) => route.abort(), /Connexion impossible/],
  ]) {
    const context = await ctx("fr");
    const page = await context.newPage();
    await page.route("**/api/checkout/quote", handler);
    await toPaymentStep(page);
    await page.locator('[data-testid="quote-error"]').waitFor();
    assert.match(await page.locator('[data-testid="quote-error"]').innerText(), expected, label);
    assert.equal(await page.locator('[data-testid="quote-error"] [role=alert]').count(), 1);
    assert.equal(await page.locator('[data-testid="pay-button"]').count(), 0);
    if (label === "500") await shot(page, "07-mobile-fr-erreur-devis", STEP);
    await context.close();
  }
});

test("création refusée (503 avance indisponible, 409 stock, 429) : message clair, on reste sur l'étape, rien n'est confirmé", async () => {
  for (const [status, body, expected] of [
    [503, { code: "ADVANCE_UNAVAILABLE" }, /momentanément indisponible/],
    [409, { error: "stock" }, /ne sont plus disponibles/],
    [429, {}, /Trop de tentatives/],
  ]) {
    const context = await ctx("fr");
    const page = await context.newPage();
    await page.route("**/api/orders", (route) => route.request().method() === "POST" ? route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) }) : route.continue());
    await toPaymentStep(page);
    await page.locator('[data-testid="method-picker"] label').first().click();
    await page.locator('[data-testid="pay-button"]').click();
    await page.locator('[data-testid="submit-error"]').waitFor();
    assert.match(await page.locator('[data-testid="submit-error"]').innerText(), expected);
    assert.ok(!page.url().includes("/commande/"), "aucune redirection : rien n'est confirmé");
    assert.ok(!(await page.locator('[data-testid="pay-button"]').isDisabled()), "le client peut réessayer");
    if (status === 503) await shot(page, "08-mobile-fr-avance-indisponible", STEP);
    await context.close();
  }
});

test("aucun moyen de paiement disponible : état explicite et rassurant, aucun bouton de paiement, aucune commande", async () => {
  const context = await ctx("fr");
  const page = await context.newPage();
  await page.route("**/api/payments/methods", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ advanceModel: false, advanceRequired: true, advancePercent: 20, providers: [] }) }));
  let orderPosts = 0;
  page.on("request", (r) => { if (r.method() === "POST" && r.url().endsWith("/api/orders")) orderPosts++; });
  await toPaymentStep(page);
  await page.locator('[data-testid="no-method"]').waitFor();
  const t = await page.locator('[data-testid="no-method"]').innerText();
  assert.match(t, /n'est pas disponible pour le moment/);
  assert.match(t, /Votre commande n'a pas été enregistrée et rien n'a été débité/);
  assert.equal(await page.locator('[data-testid="pay-button"]').count(), 0, "aucun faux bouton de paiement");
  assert.equal(await page.locator('[data-testid="method-picker"]').count(), 0);
  const order = await page.evaluate(() => ({ alert: document.querySelector('[data-testid="no-method"]').getBoundingClientRect().top, recap: document.querySelector('[data-testid="breakdown"]').getBoundingClientRect().top }));
  assert.ok(order.alert < order.recap, "le message « aucun moyen disponible » apparaît AVANT le récapitulatif");
  assert.equal(orderPosts, 0);
  assert.equal(await page.locator('[data-tone="success"]').count(), 0);
  await shot(page, "09-mobile-fr-aucun-moyen-disponible", STEP);
  await context.close();

  const ar = await ctx("ar");
  const p2 = await ar.newPage();
  await p2.route("**/api/payments/methods", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ advanceModel: false, advanceRequired: true, advancePercent: 20, providers: [] }) }));
  await toPaymentStep(p2);
  await p2.locator('[data-testid="no-method"]').waitFor();
  assert.match(await p2.locator('[data-testid="no-method"]').innerText(), /دفع العربون غير متاح حاليا/);
  await shot(p2, "10-mobile-ar-aucun-moyen-disponible", STEP);
  await ar.close();
});

test("double clic sur « Payer l'avance » : une seule commande envoyée", async () => {
  const context = await ctx("fr");
  const page = await context.newPage();
  let posts = 0;
  await page.route("**/api/orders", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    posts++;
    await new Promise((r) => setTimeout(r, 1500));
    return route.continue();
  });
  await toPaymentStep(page);
  await page.locator('[data-testid="method-picker"] label').first().click();
  const btn = page.locator('[data-testid="pay-button"]');
  await btn.dblclick();
  await btn.click({ force: true, timeout: 2000 }).catch(() => {});
  await page.waitForURL(/\/commande\//, { timeout: 30_000 });
  assert.equal(posts, 1, "une seule requête de création");
  assert.equal(Number((await sql`SELECT count(*) FROM orders WHERE customer_phone = '+216 55 111 222' AND status = 'AWAITING_ADVANCE'`)[0].count) >= 1, true);
  await context.close();
});

test("lien de suivi invalide : message clair, aucune donnée", async () => {
  const context = await ctx("fr");
  const page = await context.newPage();
  await page.goto(`${BASE}/commande/${T("nexistepas")}`, { waitUntil: "domcontentloaded" });
  await page.locator('[data-testid="invalid-link"]').waitFor();
  assert.match(await page.locator("body").innerText(), /lien de suivi est invalide/);
  assert.equal(await page.locator('[data-testid="status-panel"]').count(), 0);
  await context.close();
});

// ═════════════════════════════════════════════════════════════════════════
test("non-régression (mode historique, avance non exigée) : paiement à la livraison seul, plus d'« avance » déclarative, commande enregistrée", { skip: !LEGACY && "BASE_LEGACY non défini" }, async () => {
  const context = await ctx("fr");
  const page = await context.newPage();
  await toPaymentStep(page, LEGACY);
  await page.getByText("Mode de paiement").waitFor({ timeout: 60_000 });
  const t = await bodyText(page);
  assert.match(t, /Payer à la livraison/);
  assert.equal(await page.getByRole("button", { name: /Payer une avance/ }).count(), 0, "l'option « avance » déclarative est retirée");
  assert.equal(await page.locator("#field-advance, #field-payref").count(), 0, "aucun champ d'avance ni de référence saisie à la main");
  assert.equal(await page.locator('[data-testid="advance-step"]').count(), 0);
  await shot(page, "11-mobile-fr-mode-historique", "#order");
  await page.getByRole("button", { name: /Confirmer la commande/ }).click();
  await page.getByText(/Commande #\d+ reçue/).waitFor({ timeout: 30_000 });
  assert.match(await bodyText(page), /Paiement à la livraison/);
  await context.close();
});

test("avance exigée SANS moyen opérationnel (serveur réel, sans interception) : état explicite, aucun bouton de paiement, aucune commande possible", { skip: !process.env.BASE_REQUIRED && "BASE_REQUIRED non défini" }, async () => {
  const REQ = process.env.BASE_REQUIRED;
  for (const lang of ["fr", "ar"]) {
    const context = await ctx(lang);
    const page = await context.newPage();
    let orderPosts = 0;
    page.on("request", (r) => { if (r.method() === "POST" && r.url().endsWith("/api/orders")) orderPosts++; });
    await toPaymentStep(page, REQ);
    await page.locator('[data-testid="no-method"]').waitFor({ timeout: 60_000 });
    assert.equal(await page.locator('[data-testid="pay-button"]').count(), 0, "aucun faux bouton de paiement");
    assert.equal(await page.locator('[data-tone="success"]').count(), 0);
    assert.equal(orderPosts, 0);
    // La page d'accueil existante n'a pas de <main> et déborde déjà horizontalement (hors périmètre) :
    // on vérifie que NOTRE bloc, lui, tient dans l'écran.
    await a11yBasics(page, lang, { requireMain: false, checkOverflow: false });
    const box = await page.locator('[data-testid="no-method"]').boundingBox();
    assert.ok(box.x >= 0 && box.x + box.width <= 375 + 1, `bloc « aucun moyen » dans l'écran (x=${box.x}, largeur=${box.width})`);
    if (lang === "fr") await shot(page, "12-mobile-fr-avance-exigee-sans-moyen-serveur-reel", STEP);
    await context.close();
  }
});
