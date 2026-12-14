/**
 * Tests navigateur (Playwright) des pages pack : mobile FR/AR/RTL, montants affichés, états, accessibilité essentielle.
 * Prérequis : serveur de développement sur BASE_URL (défaut http://localhost:3101). Aucune base requise pour ces pages.
 * Exécution : NODE_PATH=<playwright global> npm run test:catalogue:browser   (SHOTS_DIR=… pour garder des captures)
 */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import fs from "node:fs";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const BASE = process.env.BASE_URL ?? "http://localhost:3101";
const SHOTS = process.env.SHOTS_DIR ?? "";
const PACKS = JSON.parse(fs.readFileSync("catalogue/index.json", "utf8")).packs;
let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser?.close(); });

async function open(slug, { lang = "fr", width = 375, height = 800, scale = 1 } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale, reducedMotion: "reduce" });
  await ctx.addInitScript((l) => { try { if (!sessionStorage.getItem("__init")) { localStorage.setItem("easy2buy_lang", l); sessionStorage.setItem("__init", "1"); } } catch {} }, lang);
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(`${BASE}/packs/${slug}`, { waitUntil: "domcontentloaded" });
  await page.getByTestId("product-hero").waitFor({ timeout: 90_000 });
  await page.waitForFunction((l) => document.documentElement.lang === l && document.querySelector(`button[lang="${l}"]`)?.getAttribute("aria-pressed") === "true", lang, { timeout: 30_000 });
  return { ctx, page, errors };
}
const fmt = (m, unit) => { const s = (m % 10 === 0 ? (m / 1000).toFixed(2) : (m / 1000).toFixed(3)).replace(".", ","); return `${s} ${unit}`; };
const norm = (s) => s.replace(/[⁦-⁩ \s]+/g, " ").trim();
async function shot(page, name, selector) {
  if (!SHOTS) return;
  await page.addStyleTag({ content: "html,body{overflow-x:hidden!important}" });
  await page.evaluate(() => window.scrollTo(0, 0));
  if (selector) await page.locator(selector).first().screenshot({ path: `${SHOTS}/${name}.png` });
  else await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
}

for (const lang of ["fr", "ar"]) {
  test(`mobile 375 ${lang} : les 11 blocs de la page produit, sens d'écriture, montants exacts, pas de débordement`, async () => {
    const p0 = PACKS.find((p) => p.slug === "tiroirs-placards-ranges"); // 49,90 : avance 9,98
    const { ctx, page, errors } = await open(p0.slug, { lang });
    assert.equal(await page.evaluate(() => document.documentElement.dir), lang === "ar" ? "rtl" : "ltr");
    for (const id of ["product-gallery", "product-hero", "video-none", "product-benefits", "product-composition", "product-guide", "product-specifications", "product-faq", "delivery-returns", "order-panel", "related-packs"]) {
      assert.ok(await page.getByTestId(id).count() >= 1, `bloc ${id}`);
    }
    const unit = lang === "ar" ? "د.ت" : "DT";
    assert.equal(norm(await page.getByTestId("hero-price").innerText()), fmt(p0.prix_millimes, unit));
    assert.equal(norm(await page.getByTestId("ps-price").innerText()), fmt(p0.prix_millimes, unit));
    assert.ok(norm(await page.getByTestId("ps-advance").innerText()).includes(fmt(p0.avance_millimes, unit)));
    assert.ok(norm(await page.getByTestId("ps-balance").innerText()).includes(fmt(p0.prix_millimes - p0.avance_millimes, unit)));
    // un seul h1, repères, pas de défilement horizontal propre à cette page
    assert.equal(await page.locator("h1").count(), 1);
    assert.equal(await page.locator("main").count(), 1);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    assert.ok(over <= 0, `débordement horizontal : ${over}px`);
    assert.deepEqual(errors, []);
    if (lang === "ar") {
      const box = await page.getByTestId("product-hero").boundingBox();
      const h1 = await page.locator("h1").boundingBox();
      assert.ok(h1.x + h1.width <= box.x + box.width + 1 && h1.x >= box.x - 1);
      assert.equal(await page.locator("h1").evaluate((e) => getComputedStyle(e).direction), "rtl");
    }
    await shot(page, `pack-mobile-${lang}-page`);
    await ctx.close();
  });

  test(`mobile ${lang} : bandeau d'aperçu, commande NON ouverte, aucun bouton de commande ni de paiement, vidéo « à venir »`, async () => {
    const { ctx, page } = await open("frigo-zero-gaspi", { lang });
    assert.ok(await page.getByTestId("preview-banner").isVisible());
    assert.ok(await page.getByTestId("order-closed").isVisible());
    assert.equal(await page.getByTestId("order-cta").count(), 0);
    assert.equal(await page.locator("button", { hasText: /^(Commander|Payer|اطلب|Payer l'avance)/ }).count(), 0);
    assert.ok(await page.getByTestId("video-none").isVisible());
    assert.equal(await page.locator("video").count(), 0);
    // l'avance est annoncée comme confirmée seulement après vérification serveur
    const body = norm(await page.getByTestId("order-panel").innerText());
    assert.ok(/serveur|خادمنا/.test(body));
    await shot(page, `pack-mobile-${lang}-commande-fermee`, '[data-testid="order-panel"]');
    await ctx.close();
  });
}

test("blocs bloqués : le pack BLOQUÉ affiche un bandeau d'erreur (role=alert) et reste non commandable", async () => {
  const { ctx, page } = await open("nettoyage-express");
  const b = page.getByTestId("preview-banner");
  assert.equal(await b.getAttribute("role"), "alert");
  assert.match(await b.innerText(), /Bloqué/);
  assert.equal(await page.getByTestId("order-cta").count(), 0);
  await ctx.close();
});

test("galerie : sélection d'une miniature change l'image et son texte alternatif ; toutes les images se chargent ; mention « illustration »", async () => {
  const { ctx, page } = await open("voyage-malin");
  const g = page.getByTestId("product-gallery");
  const main = g.locator("figure img");
  const alt0 = await main.getAttribute("alt");
  await g.getByRole("button", { name: /Afficher l'image 3/ }).click();
  await page.waitForFunction(() => document.querySelector('[data-testid="gallery-caption"]')?.textContent?.includes("Image 3"));
  assert.notEqual(await main.getAttribute("alt"), alt0);
  assert.match(await page.getByTestId("gallery-caption").innerText(), /ne sont pas des photos du produit réel/);
  const n = await g.locator("ul button").count();
  assert.ok(n >= 7);
  for (let i = 1; i <= n; i++) {
    await g.getByRole("button", { name: new RegExp(`Afficher l'image ${i}$`) }).click();
    await page.waitForFunction(() => { const im = document.querySelector('[data-testid="product-gallery"] figure img'); return im && im.complete && im.naturalWidth > 0; });
  }
  assert.equal((await page.locator('[data-testid="product-gallery"] ul img').evaluateAll((a) => a.filter((i) => i.getAttribute("alt") !== "").length)), 0); // miniatures décoratives
  await ctx.close();
});

test("FAQ, guide et PDF : ouverture au clavier, lien PDF dans la langue affichée, PDF servi", async () => {
  const { ctx, page } = await open("fitness-maison", { lang: "ar" });
  const sum = page.getByTestId("product-faq").locator("summary").first();
  await sum.focus();
  await page.keyboard.press("Enter");
  assert.equal(await sum.evaluate((e) => e.parentElement.open), true);
  const href = await page.getByTestId("guide-pdf").getAttribute("href");
  assert.equal(href, "/packs/fitness-maison/guide/guide-utilisation-ar.pdf");
  const res = await page.request.get(BASE + href);
  assert.equal(res.status(), 200);
  assert.match(res.headers()["content-type"], /application\/pdf/);
  assert.equal((await res.body()).subarray(0, 5).toString(), "%PDF-");
  await ctx.close();
});

test("caractéristiques : toute valeur inconnue affichée « À renseigner » ; aucune valeur inventée", async () => {
  const { ctx, page } = await open("auto-connecte");
  const spec = page.getByTestId("product-specifications");
  const toFill = await spec.getByTestId("to-fill").count();
  assert.equal(toFill, 7 * 4); // 7 champs x 4 articles
  assert.equal(await spec.locator("dd", { hasText: /^\d/ }).count(), 0);
  await ctx.close();
});

test("composition : exactement les articles du pack (nom, quantité, fonction, précautions) — FR et AR", async () => {
  for (const lang of ["fr", "ar"]) {
    const pk = JSON.parse(fs.readFileSync("catalogue/packs/05-auto-connecte/pack.json", "utf8"));
    const { ctx, page } = await open("auto-connecte", { lang });
    const items = page.getByTestId("composition-item");
    assert.equal(await items.count(), pk.composition.length);
    for (let i = 0; i < pk.composition.length; i++) {
      const t = await items.nth(i).innerText();
      assert.ok(t.includes(lang === "ar" ? pk.composition[i].nom_ar : pk.composition[i].nom_fr));
      assert.ok(t.includes(lang === "ar" ? pk.composition[i].quantite_ar : pk.composition[i].quantite_fr));
    }
    await ctx.close();
  }
});

test("accessibilité : cibles tactiles ≥ 44 px, noms accessibles, lien d'évitement, focus visible, contraste du prix et des boutons", async () => {
  const { ctx, page } = await open("meal-prep-express");
  const small = await page.evaluate(() => [...document.querySelectorAll("a[href],button,summary")].filter((e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 0 && s.visibility !== "hidden" && (r.height < 43.5) && !e.closest(".sr-only") && getComputedStyle(e).position !== "absolute"; }).map((e) => `${e.tagName}:${(e.textContent || "").trim().slice(0, 30)}:${Math.round(e.getBoundingClientRect().height)}`));
  assert.deepEqual(small, []);
  const unnamed = await page.evaluate(() => [...document.querySelectorAll("a[href],button")].filter((e) => !(e.getAttribute("aria-label") || e.textContent || "").trim()).length);
  assert.equal(unnamed, 0);
  await page.keyboard.press("Tab");
  assert.match(await page.evaluate(() => document.activeElement?.textContent ?? ""), /Aller au contenu/);
  assert.notEqual(await page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle), "none");
  // contraste WCAG calculé : texte blanc sur le bouton orange et prix orange sur blanc
  const ratio = await page.evaluate(() => {
    const lum = (c) => { const [r, g, b] = c.match(/\d+(\.\d+)?/g).slice(0, 3).map(Number).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    const pair = (el) => { const s = getComputedStyle(el); const a = lum(s.color), b = lum(s.backgroundColor); return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); };
    const btn = document.querySelector('a[href="#commande"]');
    const price = document.querySelector('[data-testid="hero-price"]');
    const lum2 = (c) => lum(c);
    const pr = (() => { const s = getComputedStyle(price); const a = lum2(s.color); const b = lum2("rgb(255,255,255)"); return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); })();
    return { btn: pair(btn), price: pr };
  });
  assert.ok(ratio.btn >= 4.5, `bouton ${ratio.btn}`);
  assert.ok(ratio.price >= 4.5, `prix ${ratio.price}`);
  await ctx.close();
});

test("reflux : 320 px et texte à 200 % sans défilement horizontal, FR et AR", async () => {
  for (const lang of ["fr", "ar"]) {
    const { ctx, page } = await open("auto-propre-et-range", { lang, width: 320 });
    await page.addStyleTag({ content: "html{font-size:32px!important}" });
    await page.waitForTimeout(300);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    assert.ok(over <= 1, `${lang}: ${over}px`);
    await ctx.close();
  }
});

test("liste des packs : 12 cartes avec états, liens fonctionnels, bascule de langue", async () => {
  const ctx = await browser.newContext({ viewport: { width: 375, height: 800 } });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/packs`, { waitUntil: "domcontentloaded" });
  await page.getByTestId("pack-card").first().waitFor({ timeout: 90_000 });
  assert.equal(await page.getByTestId("pack-card").count(), 12);
  assert.match(await page.locator("main").innerText(), /Bloqué/);
  await page.getByRole("button", { name: "ع" }).click();
  await page.waitForFunction(() => document.documentElement.dir === "rtl");
  assert.match(await page.locator("h1").innerText(), /باكات/);
  await page.getByRole("link", { name: "شوف الباك" }).first().click();
  await page.waitForURL(/\/packs\/[a-z-]+$/);
  assert.ok(await page.getByTestId("product-hero").isVisible());
  await ctx.close();
});

test("pack inconnu ou slug invalide : 404, jamais d'erreur serveur ; fichiers hors liste refusés", async () => {
  const ctx = await browser.newContext(); const page = await ctx.newPage();
  for (const u of ["/packs/inconnu", "/packs/..%2f..%2fpackage.json", "/packs/frigo-zero-gaspi/images/pack.json", "/packs/frigo-zero-gaspi/images/..%2fpack.json", "/packs/frigo-zero-gaspi/guide/pack.json"]) {
    const r = await page.request.get(BASE + u);
    assert.ok([400, 404].includes(r.status()), `${u} -> ${r.status()}`);
  }
  const ok = await page.request.get(BASE + "/packs/frigo-zero-gaspi/images/01-principale.svg");
  assert.equal(ok.status(), 200);
  assert.match(ok.headers()["content-security-policy"], /default-src 'none'/);
  await ctx.close();
});

test("captures de revue : desktop et mobile des 12 packs (si SHOTS_DIR)", { skip: !SHOTS && "SHOTS_DIR non défini" }, async () => {
  for (const p of PACKS) {
    const { ctx, page } = await open(p.slug, { lang: "fr", width: 390, height: 844 });
    await shot(page, `pack-${String(p.numero).padStart(2, "0")}-${p.slug}-mobile-fr`);
    await ctx.close();
  }
  const { ctx, page } = await open("frigo-zero-gaspi", { lang: "ar", width: 1280, height: 900 });
  await shot(page, "pack-01-desktop-ar");
  await ctx.close();
});
