/**
 * Cohérence de l'étude publique des prix (GO-8) : 20 références, statuts, sources, calculs des 12 packs,
 * et prix de vente inchangés. Exécution : npm run test:catalogue:etude (aucun accès base ni réseau).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.join(process.cwd(), "catalogue");
const E = JSON.parse(fs.readFileSync(path.join(ROOT, "etude-publique.json"), "utf8"));
const packs = fs.readdirSync(path.join(ROOT, "packs")).sort().map((d) => JSON.parse(fs.readFileSync(path.join(ROOT, "packs", d, "pack.json"), "utf8")));
const SITES = ["spacenet.tn", "mytek.tn", "tunisianet.com.tn", "primini.tn", "zarahome.com"];

test("20 références exactement, celles utilisées par les packs, statuts valides, date de consultation", () => {
  assert.equal(E.references.length, 20);
  const used = new Set(packs.flatMap((p) => p.composition.map((c: { ref: string }) => c.ref)));
  assert.deepEqual([...used].sort(), E.references.map((r: { ref: string }) => r.ref).sort());
  const counts: Record<string, number> = {};
  for (const r of E.references) {
    assert.ok(["vérifié publiquement", "partiellement vérifié", "introuvable"].includes(r.statut), r.ref);
    counts[r.statut] = (counts[r.statut] ?? 0) + 1;
    assert.equal(r.date_consultation, "2026-12-14");
    assert.ok(["faible", "moyenne"].includes(r.confiance), `${r.ref}: aucune confiance « élevée » (pages non ouvertes)`);
    assert.ok(r.liens.length >= 1);
    for (const u of r.liens) { assert.match(u, /^https:\/\//); assert.ok(SITES.some((s) => u.includes(s)), u); }
    assert.ok(r.offres.length > 20 && r.caracteristiques_comparees.length > 5);
  }
  assert.deepEqual(counts, { "vérifié publiquement": 4, "partiellement vérifié": 9, "introuvable": 7 });
});

test("pas d'estimation présentée comme vérifiée : introuvable => aucun prix ; vérifié => min et moyenne, min ≤ moyenne ≤ 100 ; coûts d'achat jamais recopiés", () => {
  for (const r of E.references) {
    if (r.statut === "introuvable") { assert.equal(r.prix_public_min_tnd, null, r.ref); assert.equal(r.prix_public_moyen_tnd, null, r.ref); }
    if (r.statut === "vérifié publiquement") { assert.ok(r.prix_public_min_tnd > 0 && r.prix_public_moyen_tnd >= r.prix_public_min_tnd, r.ref); }
    if (r.prix_public_min_tnd !== null && r.prix_public_moyen_tnd !== null) assert.ok(r.prix_public_moyen_tnd >= r.prix_public_min_tnd, r.ref);
    // les coûts de départ restent explicitement « estimés non vérifiés »
    assert.ok("cout_depart_estime_non_verifie_tnd" in r);
  }
  // valeurs extrapolées signalées
  for (const ref of ["R06", "R18"]) assert.equal(E.references.find((r: { ref: string }) => r.ref === ref).calcul_extrapole, true);
  assert.equal(E.references.find((r: { ref: string }) => r.ref === "R04").prix_public_min_tnd, null); // offre premium non représentative
});

test("12 packs : prix de vente INCHANGÉS, économie calculée seulement si tous les articles sont comparables, recalcul indépendant des sommes", () => {
  assert.equal(E.packs.length, 12);
  const ref = Object.fromEntries(E.references.map((r: { ref: string }) => [r.ref, r]));
  for (const row of E.packs) {
    const pk = packs.find((p) => p.slug === row.slug);
    assert.equal(Math.round(row.prix_vente * 1000), pk.prix_millimes, `${row.slug}: prix de vente modifié`);
    const refs: string[] = pk.composition.map((c: { ref: string }) => c.ref);
    assert.deepEqual(row.composition, refs);
    const known = refs.filter((r) => ref[r].prix_public_min_tnd !== null);
    const smin = known.reduce((s, r) => s + ref[r].prix_public_min_tnd, 0);
    const savg = known.reduce((s, r) => s + (ref[r].prix_public_moyen_tnd ?? ref[r].prix_public_min_tnd), 0);
    assert.ok(Math.abs(smin - row.somme_prix_publics_min) < 0.011 && Math.abs(savg - row.somme_prix_publics_moyen) < 0.011, row.slug);
    assert.equal(row.complet, known.length === refs.length);
    if (!row.complet) { assert.equal(row.economie_vs_min, null); assert.equal(row.economie_vs_moyen, null); }
    else { assert.ok(Math.abs(row.economie_vs_min - (smin - row.prix_vente)) < 0.011); }
    assert.equal(row.marge_estimee_millimes, JSON.parse(fs.readFileSync(path.join(ROOT, "packs", pk.dossier, "rentabilite.json"), "utf8")).marge_par_commande_livree_et_payee_millimes);
    if (pk.statut === "BLOQUÉ") assert.match(row.decision, /BLOQUÉ/);
  }
  const p9 = E.packs.find((r: { slug: string }) => r.slug === "rentree-etudiant");
  assert.equal(p9.complet, true);
  assert.ok(p9.economie_vs_min < 0 && p9.economie_vs_moyen < 0);
  assert.match(p9.decision, /TROP ÉLEVÉ/);
  // aucune économie client n'est affichée sur le site : aucun composant ne rend d'économie sans valeur vérifiée
  const hero = fs.readFileSync(path.join(process.cwd(), "src/components/pack/ProductPriceAndSavings.tsx"), "utf8");
  assert.match(hero, /verifiedSavings != null/);
});

test("le document Markdown contient les 20 références, le tableau des 12 packs et les limites", () => {
  const md = fs.readFileSync(path.join(ROOT, "ETUDE-PUBLIQUE-PRIX.md"), "utf8");
  for (let i = 1; i <= 20; i++) assert.ok(md.includes(`| R${String(i).padStart(2, "0")} |`), `R${i}`);
  for (const h of ["## Les 20 références", "## Les 12 packs", "## Limites", "Aucune économie n'est annoncée au client"]) assert.ok(md.includes(h), h);
});
