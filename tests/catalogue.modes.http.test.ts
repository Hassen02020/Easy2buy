/**
 * Modes de build du catalogue (serveurs de PRODUCTION lancés par l'opérateur du test) :
 *  - BASE_PROD    : `next start` sans CATALOGUE_PREVIEW  -> aucun pack, aucune image, aucun PDF visibles
 *  - BASE_PREVIEW : `next start` avec CATALOGUE_PREVIEW=1 -> aperçu interne ; noindex partout
 * Exécution : npm run test:catalogue:modes
 */
import { test } from "node:test";
import assert from "node:assert/strict";

const PROD = process.env.BASE_PROD ?? "";
const PREVIEW = process.env.BASE_PREVIEW ?? "";
const get = (base: string, p: string) => fetch(base + p, { redirect: "manual" });

test("production (sans aperçu) : pages, images et PDF des 12 packs introuvables ; liste vide ; noindex", { skip: !PROD && "BASE_PROD non défini" }, async () => {
  const slugs = ["frigo-zero-gaspi", "meal-prep-express", "nettoyage-express", "tiroirs-placards-ranges", "auto-connecte", "auto-propre-et-range", "fitness-maison", "voyage-malin", "rentree-etudiant", "lunch-et-sport", "bureau-lumiere", "salle-de-bain-rangee"];
  for (const s of slugs) {
    assert.equal((await get(PROD, `/packs/${s}`)).status, 404, `page ${s}`);
    assert.equal((await get(PROD, `/packs/${s}/images/01-principale.svg`)).status, 404, `image ${s}`);
    assert.equal((await get(PROD, `/packs/${s}/guide/guide-utilisation-fr.pdf`)).status, 404, `pdf ${s}`);
  }
  const list = await get(PROD, "/packs");
  assert.equal(list.status, 200);
  const html = await list.text();
  assert.ok(!/data-testid="pack-card"/.test(html));
  assert.ok(!/frigo-zero-gaspi|Frigo Zéro Gaspi/.test(html), "le nom d'un pack fuit dans la liste publique");
  assert.match(html, /noindex/);
  // aucune fuite des données internes (coûts, marges) dans la réponse publique
  for (const re of [/rentabilite/i, /marge/i, /fournisseur/i]) assert.ok(!re.test(html), String(re));
});

test("aperçu interne : page 200, noindex, bandeau d'état, aucune donnée de coût dans le HTML ni dans les fichiers servis", { skip: !PREVIEW && "BASE_PREVIEW non défini" }, async () => {
  const r = await get(PREVIEW, "/packs/frigo-zero-gaspi");
  assert.equal(r.status, 200);
  const html = await r.text();
  assert.match(html, /noindex/);
  assert.match(html, /Aperçu interne/);
  assert.match(html, /49,90|69,90/);
  // la marge, les coûts d'achat et les hypothèses ne sont JAMAIS envoyés au navigateur
  for (const re of [/marge_par_commande/, /cout_composants/, /hypotheses/, /concurrent_estime/, /publicite/i]) assert.ok(!re.test(html), String(re));
  for (const f of ["rentabilite.json", "pack.json", "specifications.json", "seo.md"]) {
    assert.equal((await get(PREVIEW, `/packs/frigo-zero-gaspi/images/${f}`)).status, 404);
    assert.equal((await get(PREVIEW, `/packs/frigo-zero-gaspi/guide/${f}`)).status, 404);
  }
  const img = await get(PREVIEW, "/packs/frigo-zero-gaspi/images/01-principale.svg");
  assert.equal(img.status, 200);
  assert.match(img.headers.get("content-type") ?? "", /image\/svg\+xml/);
  assert.equal(img.headers.get("x-content-type-options"), "nosniff");
  const pdf = await get(PREVIEW, "/packs/frigo-zero-gaspi/guide/guide-utilisation-ar.pdf");
  assert.equal(pdf.status, 200);
  assert.equal(Buffer.from(await pdf.arrayBuffer()).subarray(0, 5).toString(), "%PDF-");
});
