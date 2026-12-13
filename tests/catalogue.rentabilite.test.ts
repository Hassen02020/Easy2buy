/**
 * Recalcul INDÉPENDANT de la rentabilité des 12 packs : autre langage que le générateur Python (TypeScript, BigInt,
 * fractions exactes) et autres sources de données (coûts de départ / prix concurrents recopiés de l'étude initiale
 * modele.py, pas de data_refs.py). Les deux calculs doivent concorder à ±1 millime par ligne.
 * Exécution : npm run test:catalogue:rentabilite  (aucun accès base ni réseau)
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

// [départ TND, concurrent TND] — étude initiale (hypothèses non vérifiées)
const REF: Record<string, [string, string]> = {
  R01: ["9.0", "30"], R02: ["8.0", "25"], R03: ["2.5", "10"], R04: ["6.0", "25"], R05: ["1.8", "8"], R06: ["4.0", "15"], R07: ["5.0", "18"],
  R08: ["5.0", "20"], R09: ["2.5", "10"], R10: ["4.0", "20"], R11: ["4.5", "20"], R12: ["2.5", "10"], R13: ["11.0", "40"], R14: ["5.0", "25"],
  R15: ["4.5", "20"], R16: ["5.5", "22"], R17: ["7.0", "32"], R18: ["4.0", "15"], R19: ["2.5", "12"], R20: ["7.0", "30"],
};

const B = BigInt; // pas de littéraux BigInt : la cible TypeScript du projet est inférieure à ES2020
const pow10 = (k: number): bigint => { let r = B(1); for (let i = 0; i < k; i++) r = r * B(10); return r; };
type Q = { n: bigint; d: bigint };
const gcd = (a: bigint, b: bigint): bigint => (b === B(0) ? (a < B(0) ? -a : a) : gcd(b, a % b));
const q = (n: bigint, d = B(1)): Q => { const g = gcd(n, d) || B(1); const s = d < B(0) ? -B(1) : B(1); return { n: (s * n) / g, d: (s * d) / g }; };
const add = (a: Q, b: Q) => q(a.n * b.d + b.n * a.d, a.d * b.d);
const sub = (a: Q, b: Q) => q(a.n * b.d - b.n * a.d, a.d * b.d);
const mul = (a: Q, b: Q) => q(a.n * b.n, a.d * b.d);
const div = (a: Q, b: Q) => q(a.n * b.d, a.d * b.n);
const dec = (s: string): Q => { const [i, f = ""] = s.split("."); return q(BigInt(i + f), pow10(f.length)); };
const round = (a: Q): number => Number((B(2) * a.n + a.d) / (B(2) * a.d)); // plus proche, 0,5 vers le haut (valeurs positives)
const roundAny = (a: Q): number => (a.n >= B(0) ? round(a) : -round(q(-a.n, a.d)));

// hypothèses (documentées dans catalogue/RENTABILITE-DETAIL.md)
const COEF = q(B(145), B(100)), EMBAL = q(B(1500)), PUB = q(B(10000)), CONF = q(B(1000)), REFUS = q(B(18), B(100)), COUT_REFUS = q(B(9000)), PERTE = q(B(8), B(100)), CASSE = q(B(2), B(100)), PAY_PCT = q(B(2), B(100)), PAY_FIX = q(B(300));

function compute(refs: string[], priceTnd: number) {
  const price = q(BigInt(Math.round(priceTnd * 1000)));
  const fob = refs.reduce((s, r) => add(s, mul(dec(REF[r][0]), q(B(1000)))), q(B(0)));
  const rendu = mul(fob, COEF);
  const d = sub(q(B(1)), REFUS);
  const advance = q(BigInt(round(mul(price, q(B(20), B(100))))));
  return {
    prix_de_vente: round(price),
    cout_composants_depart: -round(fob),
    approvisionnement_fret_douane: -round(sub(rendu, fob)),
    emballage: -round(EMBAL),
    provision_casse_defaut: -round(mul(rendu, CASSE)),
    publicite: -round(div(PUB, d)),
    confirmation_commande: -round(div(CONF, d)),
    frais_de_paiement: -round(div(add(mul(PAY_PCT, advance), PAY_FIX), d)),
    provision_refus_et_retours: -round(div(mul(REFUS, add(COUT_REFUS, mul(PERTE, rendu))), d)),
    autres_charges_variables: 0,
  } as Record<string, number>;
}

const ROOT = path.join(process.cwd(), "catalogue", "packs");

test("recalcul indépendant (TypeScript/BigInt) = rentabilite.json (Python) à ±1 millime par ligne, 12 packs", () => {
  const dirs = fs.readdirSync(ROOT).sort();
  assert.equal(dirs.length, 12);
  for (const d of dirs) {
    const pack = JSON.parse(fs.readFileSync(path.join(ROOT, d, "pack.json"), "utf8"));
    const r = JSON.parse(fs.readFileSync(path.join(ROOT, d, "rentabilite.json"), "utf8"));
    const refs: string[] = pack.composition.map((c: { ref: string }) => c.ref);
    const mine = compute(refs, pack.prix_millimes / 1000);
    for (const k of Object.keys(mine)) assert.ok(Math.abs(mine[k] - r.detail_par_commande_livree_millimes[k]) <= 1, `${d} ${k}: ${mine[k]} vs ${r.detail_par_commande_livree_millimes[k]}`);
    const marge = Object.values(mine).reduce((a, b) => a + b, 0);
    assert.ok(Math.abs(marge - r.marge_par_commande_livree_et_payee_millimes) <= 4, `${d} marge ${marge} vs ${r.marge_par_commande_livree_et_payee_millimes}`);
    // le verdict découle bien du seuil recalculé indépendamment
    assert.equal(marge >= 10000, r.seuil_atteint, `${d} seuil`);
    // concurrent estimé indépendant
    const comp = refs.reduce((s, x) => s + Number(REF[x][1]) * 1000, 0);
    assert.equal(comp, r.concurrent_estime_millimes, `${d} concurrent`);
    assert.equal(roundAny(q(BigInt(comp) * B(85), B(100))) >= pack.prix_millimes, r.prix_competitif_estime, `${d} compétitif`);
  }
});

test("le seuil des packs BLOQUÉS est confirmé par le recalcul : marge < 10 DT ou prix non compétitif", () => {
  for (const [dir, refs, price] of [["03-nettoyage-express", ["R06", "R07"], 39.9], ["11-bureau-lumiere", ["R19", "R08", "R18"], 49.9]] as const) {
    const m = Object.values(compute([...refs], price)).reduce((a, b) => a + b, 0);
    const comp = refs.reduce((s, x) => s + Number(REF[x][1]) * 1000, 0);
    const competitif = price * 1000 <= comp * 0.85;
    assert.ok(m < 10000 || !competitif, `${dir} : marge ${m}, compétitif ${competitif}`);
    assert.equal(JSON.parse(fs.readFileSync(path.join(ROOT, dir, "pack.json"), "utf8")).statut, "BLOQUÉ");
  }
});
