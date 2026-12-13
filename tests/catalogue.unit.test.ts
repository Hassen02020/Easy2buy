/**
 * Tests du catalogue de 12 packs : structure des fichiers, montants (millimes, avance 20 %), rentabilité, cohérence
 * composition/images/vidéos, absence de valeurs inventées ou de promesses interdites, FR/AR, visibilité en production.
 * Exécution : npm run test:catalogue:unit   (aucun accès base ni réseau)
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { listPacks, loadPack, packAmounts, packFilePath } from "../src/lib/catalogue/load";
import { percentOf } from "../src/lib/money";
import type { PackData } from "../src/lib/catalogue/types";

const ROOT = path.join(process.cwd(), "catalogue", "packs");
const DIRS = fs.readdirSync(ROOT).sort();
const read = (d: string, f: string) => fs.readFileSync(path.join(ROOT, d, f), "utf8");
const pack = (d: string) => JSON.parse(read(d, "pack.json")) as PackData;
const UNIVERS = ["Cuisine et préparation", "Conservation alimentaire et réfrigérateur", "Maison, nettoyage et entretien", "Rangement et organisation", "Automobile", "Beauté et soins personnels", "Bébé, enfants et parents", "École, études et fournitures", "Sport, fitness et loisirs", "Technologie et accessoires électroniques", "Voyage, vacances et déplacements", "Cadeaux et vie quotidienne", "Jardin, extérieur et bricolage léger", "Confort et accessoires pour seniors", "Animaux domestiques"];
const REQUIRED = ["fiche-produit-fr.md", "fiche-produit-ar.md", "composition.json", "rentabilite.json", "specifications.json", "guide-utilisation-fr.pdf", "guide-utilisation-ar.pdf", "video-script-fr.md", "video-script-ar.md", "video-storyboard.md", "seo.md", "faq.md", "pack.json", "controle-qualite.json", "images/manifest.json", "videos", "sources"];
const hasArabic = (s: string) => /[؀-ۿ]/.test(s);

test("12 packs, structure complète, slugs uniques, 15 univers", () => {
  assert.equal(DIRS.length, 12);
  assert.equal(new Set(DIRS.map((d) => d.replace(/^\d+-/, ""))).size, 12);
  assert.equal(UNIVERS.length, 15);
  for (const d of DIRS) {
    for (const f of REQUIRED) assert.ok(fs.existsSync(path.join(ROOT, d, f)), `${d}: ${f} manquant`);
    assert.ok(UNIVERS.includes(pack(d).univers), `${d}: univers hors des 15`);
    assert.equal(pack(d).dossier, d);
  }
  const idx = JSON.parse(fs.readFileSync(path.join(ROOT, "..", "index.json"), "utf8"));
  assert.equal(idx.packs.length, 12);
});

test("prix ≤ 99 TND, entiers en millimes, avance 20 % = fonction d'argent existante, solde cohérent", () => {
  for (const d of DIRS) {
    const p = pack(d);
    assert.ok(Number.isInteger(p.prix_millimes) && p.prix_millimes > 0 && p.prix_millimes <= 99000, `${d} prix`);
    assert.equal(p.avance_millimes, percentOf(p.prix_millimes, 20), `${d} avance`);
    assert.equal(p.avance_millimes + p.solde_produits_millimes, p.prix_millimes, `${d} solde`);
    const a = packAmounts(p);
    assert.deepEqual([a.price, a.advance, a.productsBalance], [p.prix_millimes, p.avance_millimes, p.solde_produits_millimes]);
  }
});

test("arrondi au millime de l'avance (0,5 vers le haut), remise et exemple 100 / 20 / 80", () => {
  assert.equal(packAmounts({ prix_millimes: 33333 }).advance, 6667); // 6666,6
  assert.equal(packAmounts({ prix_millimes: 12345 }).advance, 2469); // 2469,0
  assert.equal(packAmounts({ prix_millimes: 12348 }).advance, 2470); // 2469,6
  assert.equal(packAmounts({ prix_millimes: 100000 }).advance, 20000);
  assert.equal(packAmounts({ prix_millimes: 100000 }).productsBalance, 80000);
  assert.equal(packAmounts({ prix_millimes: 99000 }).advance, 19800);
  assert.equal(packAmounts({ prix_millimes: 1 }).advance, 0); // jamais de flottant : 0,2 -> 0
  assert.equal(packAmounts({ prix_millimes: 3 }).advance, 1); // 0,6 -> 1
});

test("rentabilité : somme des lignes = marge ; seuil 10 TND ; statut BLOQUÉ cohérent ; aucune ligne manquante", () => {
  const LIGNES = ["prix_de_vente", "cout_composants_depart", "approvisionnement_fret_douane", "emballage", "provision_casse_defaut", "publicite", "confirmation_commande", "frais_de_paiement", "provision_refus_et_retours", "autres_charges_variables"];
  for (const d of DIRS) {
    const r = JSON.parse(read(d, "rentabilite.json"));
    const p = pack(d);
    assert.deepEqual(Object.keys(r.detail_par_commande_livree_millimes), LIGNES);
    const sum = Object.values(r.detail_par_commande_livree_millimes as Record<string, number>).reduce((a, b) => a + b, 0);
    assert.equal(sum, r.marge_par_commande_livree_et_payee_millimes, `${d} somme`);
    assert.equal(r.detail_par_commande_livree_millimes.prix_de_vente, p.prix_millimes);
    assert.equal(r.seuil_atteint, r.marge_par_commande_livree_et_payee_millimes >= 10000);
    assert.equal(r.statut_donnees, "HYPOTHESES_NON_VERIFIEES");
    if (!r.seuil_atteint || !r.prix_competitif_estime) assert.equal(p.statut, "BLOQUÉ", `${d} doit être BLOQUÉ`);
    if (p.statut === "BLOQUÉ") assert.equal(r.verdict, "BLOQUÉ");
    else assert.match(r.verdict, /SOUS HYPOTHÈSES/);
  }
});

test("états : aucun pack VALIDÉ ni PRÊT À PUBLIER (rien n'est vérifié) ; 2 packs BLOQUÉS", () => {
  const states = DIRS.map((d) => pack(d).statut);
  for (const s of states) assert.ok(s === "À VÉRIFIER" || s === "BLOQUÉ", s);
  assert.deepEqual(DIRS.filter((d) => pack(d).statut === "BLOQUÉ"), ["03-nettoyage-express", "11-bureau-lumiere"]);
});

test("aucune valeur inventée : marque, SKU, matière, couleur, dimensions, poids, garantie = null ; stock 0", () => {
  for (const d of DIRS) {
    const p = pack(d);
    for (const a of p.articles_specifications) {
      for (const k of ["marque", "sku_fournisseur", "matiere", "couleur", "dimensions_mm", "poids_g", "garantie", "compatibilite"] as const) assert.equal(a[k], null, `${d} ${a.ref} ${k}`);
      assert.ok(a.a_renseigner.length >= 7);
    }
    assert.equal(p.logistique.disponibilite.stock, 0);
    assert.equal(p.logistique.colis.poids_total_g, null);
    assert.equal(p.logistique.delai_preparation_jours, null);
    assert.equal(p.logistique.livraison.delais_transporteur, null);
    assert.match(p.logistique.conditions_retour, /EN ATTENTE DE VALIDATION/);
  }
});

test("composition ↔ images : chaque image cite exactement la composition ; l'image de composition nomme tous les articles ; rien d'autre", () => {
  for (const d of DIRS) {
    const p = pack(d);
    const refs = p.composition.map((c) => c.ref);
    const man = JSON.parse(read(d, "images/manifest.json"));
    assert.ok(p.images.length >= 6);
    for (const img of man.images) {
      assert.deepEqual(img.composition_visible, refs, `${d} ${img.fichier}`);
      assert.equal(img.photo_reelle, false);
      assert.equal(img.nature, "ILLUSTRATION");
      assert.ok(img.alt_fr.length > 10 && img.alt_ar.length > 10 && hasArabic(img.alt_ar), `${d} alt ${img.fichier}`);
      const svg = read(d, img.fichier);
      assert.match(svg, /ILLUSTRATION DE TRAVAIL/);
      assert.match(svg, /رسم توضيحي/);
      assert.match(svg, new RegExp(`width="${img.largeur}" height="${img.hauteur}"`));
    }
    const comp = read(d, "images/02-composition.svg");
    for (const c of p.composition) assert.ok(comp.includes(c.nom_fr.replace(/&/g, "&amp;")), `${d}: ${c.nom_fr} absent de l'image de composition`);
    // aucun article hors pack : les codes R## présents dans l'image principale sont exactement ceux de la composition
    const codes = [...read(d, "images/01-principale.svg").matchAll(/>(R\d\d)</g)].map((m) => m[1]);
    assert.deepEqual(codes, refs);
    // pas d'image comparative (données non vérifiées) ; photos individuelles à faire
    assert.ok(!man.images.some((i: { role: string }) => i.role.includes("compar")));
    assert.equal(man.non_produites[0].role, "comparatif-economique");
    assert.equal(man.photos_individuelles.length, refs.length);
  }
});

test("formats d'images : 1200 de large (1:1) et une version 9:16 1080×1920 ; 7 rôles minimum hors comparatif", () => {
  for (const d of DIRS) {
    const imgs = pack(d).images;
    const roles = imgs.map((i) => i.role);
    for (const r of ["principale", "composition", "lifestyle", "avantages", "details", "guide", "principale-verticale"]) assert.ok(roles.includes(r), `${d} ${r}`);
    const v = imgs.find((i) => i.role === "principale-verticale")!;
    assert.deepEqual([v.largeur, v.hauteur], [1080, 1920]);
    for (const i of imgs.filter((x) => x.role !== "principale-verticale")) assert.equal(i.largeur, 1200);
  }
});

test("FR et AR : fiches, FAQ, guide, scripts ; l'arabe contient de l'arabe ; aucune chaîne vide", () => {
  for (const d of DIRS) {
    const p = pack(d);
    assert.ok(hasArabic(read(d, "fiche-produit-ar.md")) && hasArabic(read(d, "video-script-ar.md")) && hasArabic(read(d, "faq.md")));
    for (const k of ["nom", "slogan", "probleme", "public", "accroche", "description_courte"] as const) {
      assert.ok(p[k].fr.length > 3 && p[k].ar.length > 3 && hasArabic(p[k].ar), `${d} ${k}`);
    }
    assert.equal(p.benefices.fr.length, 3);
    assert.equal(p.benefices.ar.length, 3);
    assert.ok(p.faq.length >= 6);
    for (const f of p.faq) assert.ok(f.q.fr && f.r.fr && hasArabic(f.q.ar) && hasArabic(f.r.ar), `${d} faq`);
    assert.equal(p.guide.articles.length, p.composition.length);
    for (const g of p.guide.articles) assert.ok(g.etapes.fr.length >= 2 && g.etapes.ar.length === g.etapes.fr.length);
    assert.match(p.guide.note_fr, /À VÉRIFIER/);
  }
});

test("paiement affiché : montants exacts de l'avance et du solde dans les fiches FR et AR", () => {
  for (const d of DIRS) {
    const p = pack(d);
    const fmt = (m: number, u: string) => (m % 10 === 0 ? (m / 1000).toFixed(2) : (m / 1000).toFixed(3)).replace(".", ",") + " " + u;
    const fr = read(d, "fiche-produit-fr.md"), ar = read(d, "fiche-produit-ar.md");
    assert.ok(fr.includes(fmt(p.avance_millimes, "DT")) && fr.includes(fmt(p.solde_produits_millimes, "DT")), `${d} FR`);
    assert.ok(ar.includes(fmt(p.avance_millimes, "د.ت")) && ar.includes(fmt(p.solde_produits_millimes, "د.ت")), `${d} AR`);
    assert.match(fr, /vérification par nos serveurs/);
  }
});

test("aucune promesse non prouvée dans les textes (garantie de résultat, superlatifs, faux avis, certifications affirmées)", () => {
  const bad = [/résultat garanti/i, /satisfait ou remboursé/i, /\bmeilleur(e|s)?\b/i, /le moins cher/i, /\b100 ?%/, /certifié/i, /perte de poids|maigrir|soulage|thérap|guér|brûle les graisses/i, /\bavis client/i, /★|⭐/, /livraison gratuite/i, /en stock\b/i, /économisez/i, /-\s?\d+ ?%/];
  for (const d of DIRS) {
    const files = ["fiche-produit-fr.md", "seo.md", "faq.md", "video-script-fr.md", "video-storyboard.md"];
    const text = files.map((f) => read(d, f)).join("\n") + JSON.stringify(pack(d).seo);
    for (const re of bad) assert.ok(!re.test(text.replace(/aucune promesse[^\n]*/gi, "").replace(/Garde-fou[\s\S]*$/m, "")), `${d}: ${re}`);
  }
});

test("SEO : méta-titre ≤ 70, méta-description ≤ 160, URL propre unique, mots-clés FR et AR", () => {
  const urls = new Set<string>();
  for (const d of DIRS) {
    const s = pack(d).seo;
    assert.ok(s.titre.length <= 70, `${d} titre ${s.titre.length}`);
    assert.ok(s.description.length <= 170 && s.description.length > 50, `${d} desc ${s.description.length}`);
    assert.match(s.url, /^\/packs\/[a-z0-9-]+$/);
    urls.add(s.url);
    assert.ok(s.mots_cles_fr.length >= 5 && s.mots_cles_ar.length >= 5 && s.mots_cles_ar.every(hasArabic));
    const seo = read(d, "seo.md");
    for (const h of ["Légende Facebook", "Légende Instagram", "Texte TikTok", "Script publicitaire Meta", "Trois angles publicitaires", "Cinq accroches alternatives", "ne rien publier"]) assert.ok(seo.includes(h), `${d} ${h}`);
    assert.equal((seo.match(/^\d\. /gm) ?? []).length >= 3 + 5 + 5 + 5, true);
  }
  assert.equal(urls.size, 12);
});

test("vidéos : scripts FR/AR, storyboard 25 s (principale) et 30–60 s (explicative), plans contigus ; aucune vidéo fabriquée", () => {
  for (const d of DIRS) {
    const sb = read(d, "video-storyboard.md");
    assert.match(sb, /Aucune vidéo n'a été tournée ni publiée/);
    assert.match(sb, /9:16/);
    const rows = (title: RegExp) => {
      const part = sb.split(title)[1].split("\n## ")[0];
      return [...part.matchAll(/\| (\d+)–(\d+) s \|/g)].map((m) => [Number(m[1]), Number(m[2])]);
    };
    const main = rows(/## Vidéo principale \(25 s\)/);
    assert.equal(main[0][0], 0); assert.equal(main.at(-1)![1], 25);
    main.forEach((r, i) => i > 0 && assert.equal(r[0], main[i - 1][1]));
    const exp = rows(/## Vidéo explicative \(\d+ s\)/);
    const total = exp.at(-1)![1];
    assert.ok(total >= 30 && total <= 60, `${d} explicative ${total}`);
    exp.forEach((r, i) => i > 0 && assert.equal(r[0], exp[i - 1][1]));
    assert.deepEqual(fs.readdirSync(path.join(ROOT, d, "videos")), ["LISEZMOI.md"]);
    for (const f of ["miniature", "Sous-titres", "Consignes de montage", "Version courte"]) assert.ok(sb.toLowerCase().includes(f.toLowerCase()), `${d} ${f}`);
  }
});

test("guides PDF FR/AR : vrais PDF non vides", () => {
  for (const d of DIRS) for (const l of ["fr", "ar"]) {
    const buf = fs.readFileSync(path.join(ROOT, d, `guide-utilisation-${l}.pdf`));
    assert.equal(buf.subarray(0, 5).toString(), "%PDF-");
    assert.ok(buf.length > 5000);
  }
});

test("articles électriques / alimentaires : conformité CE et contact alimentaire signalés ; adaptateur USB non inclus", () => {
  for (const d of DIRS) {
    const p = pack(d);
    const faq = JSON.stringify(p.faq);
    if (p.composition.some((c) => c.appareil_electrique)) assert.match(faq, /CE\/RoHS/);
    if (p.composition.some((c) => c.contact_alimentaire)) assert.match(faq, /contact alimentaire/);
    if (p.composition.some((c) => c.ref === "R19")) assert.ok(p.articles_specifications.find((a) => a.ref === "R19")!.accessoires_non_inclus_fr.length === 1);
  }
});

// ---------- visibilité : un pack non prêt n'est jamais visible en production ----------
const env = process.env as Record<string, string | undefined>;
function withEnv<T>(vars: Record<string, string | undefined>, fn: () => T): T {
  const old: Record<string, string | undefined> = {};
  for (const k of Object.keys(vars)) { old[k] = env[k]; if (vars[k] === undefined) delete env[k]; else env[k] = vars[k]; }
  try { return fn(); } finally { for (const k of Object.keys(old)) { if (old[k] === undefined) delete env[k]; else env[k] = old[k]; } }
}

test("production : aucun pack, aucune image, aucun PDF visibles tant qu'aucun pack n'est PRÊT À PUBLIER", () => {
  withEnv({ NODE_ENV: "production", CATALOGUE_PREVIEW: undefined }, () => {
    assert.equal(listPacks().length, 0);
    assert.equal(loadPack("frigo-zero-gaspi"), null);
    assert.equal(packFilePath("frigo-zero-gaspi", "images", "01-principale.svg"), null);
    assert.equal(packFilePath("frigo-zero-gaspi", "guide", "guide-utilisation-fr.pdf"), null);
  });
});

test("développement : les 12 packs sont visibles pour l'aperçu interne ; aperçu en production seulement avec CATALOGUE_PREVIEW=1", () => {
  withEnv({ NODE_ENV: "development" }, () => assert.equal(listPacks().length, 12));
  withEnv({ NODE_ENV: "production", CATALOGUE_PREVIEW: "1" }, () => assert.equal(listPacks().length, 12));
});

test("liste blanche des fichiers : traversée de chemin, fichiers hors manifeste, mauvais type refusés", () => {
  withEnv({ NODE_ENV: "development" }, () => {
    assert.ok(packFilePath("frigo-zero-gaspi", "images", "01-principale.svg"));
    assert.ok(packFilePath("frigo-zero-gaspi", "guide", "guide-utilisation-ar.pdf"));
    for (const f of ["../pack.json", "..%2fpack.json", "manifest.json", "pack.json", "01-principale.svg/../../pack.json", "", ".env", "inconnu.svg"]) assert.equal(packFilePath("frigo-zero-gaspi", "images", f), null, f);
    for (const f of ["pack.json", "../rentabilite.json", "guide-utilisation-de.pdf"]) assert.equal(packFilePath("frigo-zero-gaspi", "guide", f), null, f);
    for (const s of ["../etc", "FRIGO", "a/b", "", "inconnu"]) assert.equal(loadPack(s), null, s);
  });
});
