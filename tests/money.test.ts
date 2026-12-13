/**
 * Tests de la règle de l'avance de 20 % — exécution : npm run test:payments:unit
 * Aucun accès base ni réseau.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  computeOrderAmounts, discountByPercent, formatDt, MoneyError, parseTnd, percentOf, toDecimalString,
} from "../src/lib/money";

const D = toDecimalString;

// ── Exemples officiels de la règle ─────────────────────────────────────────
const EXAMPLES: Array<[string, string, string]> = [
  ["19.90", "3.980", "15.920"],
  ["39.90", "7.980", "31.920"],
  ["59.90", "11.980", "47.920"],
  ["79.90", "15.980", "63.920"],
  ["99", "19.800", "79.200"],
];
for (const [price, advance, balance] of EXAMPLES) {
  test(`pack à ${price} DT : avance ${advance}, solde ${balance}`, () => {
    const a = computeOrderAmounts([{ unitPrice: price, quantity: 1 }], "0");
    assert.equal(D(a.advance), advance);
    assert.equal(D(a.productsBalance), balance);
    assert.equal(a.advance + a.productsBalance, a.productsSubtotal);
  });
}

test("les 9 paliers de prix donnent une avance exacte au centime", () => {
  for (const p of ["19.90", "29.90", "39.90", "49.90", "59.90", "69.90", "79.90", "89.90", "99"]) {
    const a = computeOrderAmounts([{ unitPrice: p, quantity: 1 }], "0");
    // 20 % d'un montant au centime = multiple de 2 millimes : jamais d'arrondi nécessaire
    assert.equal(a.advance % 2, 0, `avance non exacte pour ${p}`);
    assert.equal(a.advance * 5, a.productsSubtotal, `20 % exact pour ${p}`);
  }
});

// ── Livraison hors assiette ────────────────────────────────────────────────
test("les frais de livraison sont exclus de l'assiette des 20 %", () => {
  const sans = computeOrderAmounts([{ unitPrice: "59.90", quantity: 1 }], "0");
  const avec = computeOrderAmounts([{ unitPrice: "59.90", quantity: 1 }], "7.000");
  assert.equal(avec.advance, sans.advance);
  assert.equal(D(avec.advance), "11.980");
  assert.equal(D(avec.dueAtDelivery), "54.920"); // 47,92 + 7
  assert.equal(D(avec.total), "66.900");
});

test("montant à encaisser à la livraison = solde produits + livraison ; avance + à encaisser = total", () => {
  const a = computeOrderAmounts([{ unitPrice: "39.90", quantity: 1 }], "8");
  assert.equal(D(a.dueAtDelivery), "39.920");
  assert.equal(a.advance + a.dueAtDelivery, a.total);
});

// ── Quantités et remises ───────────────────────────────────────────────────
test("quantités multiples et plusieurs lignes", () => {
  const a = computeOrderAmounts(
    [{ unitPrice: "59.90", quantity: 2 }, { unitPrice: "19.90", quantity: 3 }],
    "7"
  );
  assert.equal(D(a.productsSubtotal), "179.500"); // 119,80 + 59,70
  assert.equal(D(a.advance), "35.900");
  assert.equal(D(a.dueAtDelivery), "150.600"); // 143,60 + 7
});

test("remise sur ligne : l'avance porte sur le montant APRÈS remise", () => {
  const a = computeOrderAmounts([{ unitPrice: "59.90", quantity: 1, discount: "10" }], "0");
  assert.equal(D(a.productsSubtotal), "49.900");
  assert.equal(D(a.advance), "9.980");
});

test("remise globale à montant fixe et remise en pourcentage", () => {
  const fixed = computeOrderAmounts([{ unitPrice: "99", quantity: 1 }], "7", "9");
  assert.equal(D(fixed.productsSubtotal), "90.000");
  assert.equal(D(fixed.advance), "18.000");
  const pct = discountByPercent(parseTnd("79.90"), 10); // 7,990
  const afterPct = computeOrderAmounts([{ unitPrice: "79.90", quantity: 1, discount: D(pct) }], "0");
  assert.equal(D(afterPct.productsSubtotal), "71.910");
  assert.equal(afterPct.advance, 14382); // 20 % de 71 910 millimes
});

test("remise supérieure au montant : refusée", () => {
  assert.throws(() => computeOrderAmounts([{ unitPrice: "19.90", quantity: 1 }], "0", "20"), MoneyError);
  assert.throws(() => computeOrderAmounts([{ unitPrice: "19.90", quantity: 1, discount: "25" }], "0"), MoneyError);
});

// ── Arrondi et exactitude ──────────────────────────────────────────────────
test("arrondi au millime (0,5 vers le haut) quand le sous-total n'est pas au centime", () => {
  assert.equal(percentOf(1, 20), 0);      // 0,2 millime → 0
  assert.equal(percentOf(3, 20), 1);      // 0,6 → 1
  assert.equal(percentOf(2, 20), 0);      // 0,4 → 0
  assert.equal(percentOf(5, 20), 1);      // 1,0 → 1
  assert.equal(percentOf(12345, 20), 2469); // 2469,0
  assert.equal(percentOf(12347, 20), 2469); // 2469,4 → 2469
  assert.equal(percentOf(12348, 20), 2470); // 2469,6 → 2470
});

test("pas d'erreur de flottant : 0,1 + 0,2 et sommes de 1 à 200 lignes à 19,90", () => {
  assert.equal(parseTnd("0.1") + parseTnd("0.2"), parseTnd("0.3"));
  const a = computeOrderAmounts([{ unitPrice: "19.90", quantity: 200 }], "0");
  assert.equal(D(a.productsSubtotal), "3980.000");
  assert.equal(D(a.advance), "796.000");
});

test("invariants sur 20 000 montants aléatoires : avance + solde = produits ; à encaisser + avance = total", () => {
  let seed = 12345;
  const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff);
  for (let i = 0; i < 20000; i++) {
    const cents = (rnd() % 9_900) + 1; // 0,01 à 99,00
    const qty = (rnd() % 20) + 1;
    const fee = rnd() % 15_000; // 0 à 15 TND en millimes
    const a = computeOrderAmounts([{ unitPrice: toDecimalString(cents * 10), quantity: qty }], toDecimalString(fee));
    assert.equal(a.advance + a.productsBalance, a.productsSubtotal);
    assert.equal(a.advance + a.dueAtDelivery, a.total);
    assert.equal(a.total, a.productsSubtotal + a.deliveryFee);
    assert.ok(Number.isInteger(a.advance) && a.advance >= 0);
    assert.equal(a.advance * 5, a.productsSubtotal, "prix au centime : 20 % exact");
  }
});

test("lecture de montants : virgule, entiers, refus des formats invalides", () => {
  assert.equal(parseTnd("19,90"), 19900);
  assert.equal(parseTnd("99"), 99000);
  assert.equal(parseTnd("0.005"), 5);
  for (const bad of ["", "abc", "1.2345", "1e3", "--1", "1.", ".5", "NaN"]) {
    assert.throws(() => parseTnd(bad), MoneyError, `« ${bad} » doit être refusé`);
  }
  assert.throws(() => parseTnd(Number.NaN), MoneyError);
  assert.throws(() => parseTnd(Infinity), MoneyError);
});

test("affichage client", () => {
  assert.equal(formatDt(3980), "3,98 DT");
  assert.equal(formatDt(99000), "99,00 DT");
  assert.equal(formatDt(14382), "14,382 DT");
  assert.equal(formatDt(0), "0,00 DT");
});

test("quantité invalide, prix négatif : refusés", () => {
  assert.throws(() => computeOrderAmounts([{ unitPrice: "19.90", quantity: 0 }], "0"), MoneyError);
  assert.throws(() => computeOrderAmounts([{ unitPrice: "19.90", quantity: 1.5 }], "0"), MoneyError);
  assert.throws(() => computeOrderAmounts([{ unitPrice: "-1", quantity: 1 }], "0"), MoneyError);
  assert.throws(() => computeOrderAmounts([{ unitPrice: "19.90", quantity: 1 }], "-1"), MoneyError);
});
