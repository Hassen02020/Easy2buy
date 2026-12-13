/**
 * Tests unitaires de l'interface « avance de 20 % » : montants affichés, arrondis en millimes, remises, livraison,
 * états de paiement visibles par le client, complétude FR/AR. Exécution : npm run test:advance-ui:unit
 * Aucun accès base ni réseau.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { formatMoney, formatNumber } from "../src/lib/payments/format";
import { quoteFromLines } from "../src/lib/payments/quote";
import { deriveCustomerPaymentState, type CustomerPaymentState } from "../src/lib/payments/customer-view";
import { ADVANCE_TEXT } from "../src/lib/payments/advance-i18n";
import { MoneyError } from "../src/lib/money";

const strip = (s: string) => s.replace(/[⁨⁩]/g, "");
const line = (price: string, qty = 1, id = 1) => ({ productId: id, name: `P${id}`, unitPrice: price, quantity: qty });

// ── Exemple officiel du GO ────────────────────────────────────────────────
test("exemple du GO : produits 100, avance 20, livraison 8, solde à la livraison 88, total 108", () => {
  const q = quoteFromLines([line("100")], "8", "Tunis");
  assert.equal(q.productsSubtotalMillimes, 100_000);
  assert.equal(q.advanceMillimes, 20_000);
  assert.equal(q.deliveryFeeMillimes, 8_000);
  assert.equal(q.dueAtDeliveryMillimes, 88_000);
  assert.equal(q.totalMillimes, 108_000);
  assert.equal(strip(formatMoney(q.advanceMillimes, "fr")), "20,00 DT");
  assert.equal(strip(formatMoney(q.dueAtDeliveryMillimes, "fr")), "88,00 DT");
  assert.equal(strip(formatMoney(q.totalMillimes, "fr")), "108,00 DT");
});

test("avance + à payer au livreur = total, pour tous les paliers de prix et plusieurs livraisons", () => {
  for (const p of ["19.90", "29.90", "39.90", "49.90", "59.90", "69.90", "79.90", "89.90", "99"]) {
    for (const fee of ["0", "7", "8", "12.5", "15"]) {
      const q = quoteFromLines([line(p)], fee, "z");
      assert.equal(q.advanceMillimes + q.dueAtDeliveryMillimes, q.totalMillimes, `${p} + ${fee}`);
      assert.equal(q.productsSubtotalMillimes + q.deliveryFeeMillimes, q.totalMillimes);
      assert.equal(q.advanceMillimes * 5, q.productsSubtotalMillimes, "20 % exact pour un prix au centime");
    }
  }
});

test("la livraison n'entre jamais dans l'assiette des 20 %", () => {
  const a = quoteFromLines([line("59.90")], "0", "z");
  const b = quoteFromLines([line("59.90")], "25", "z");
  assert.equal(a.advanceMillimes, b.advanceMillimes);
  assert.equal(b.dueAtDeliveryMillimes, a.dueAtDeliveryMillimes + 25_000);
});

// ── Arrondis en millimes, décimales irrégulières, limites ─────────────────
test("décimales irrégulières : prix à 3 décimales, arrondi au millime le plus proche (0,5 vers le haut)", () => {
  // 12,345 × 3 = 37,035 ; 20 % = 7,407 (exact)
  assert.equal(quoteFromLines([line("12.345", 3)], "0", "z").advanceMillimes, 7_407);
  // 0,333 × 7 = 2,331 ; 20 % = 0,4662 → 466 millimes
  assert.equal(quoteFromLines([line("0.333", 7)], "0", "z").advanceMillimes, 466);
  // 0,337 × 7 = 2,359 ; 20 % = 0,4718 → 472
  assert.equal(quoteFromLines([line("0.337", 7)], "0", "z").advanceMillimes, 472);
  // 0,005 × 3 = 15 millimes ; 20 % = 3 exactement
  assert.equal(quoteFromLines([line("0.005", 3)], "0", "z").advanceMillimes, 3);
  // 0,0025 impossible : refusé (plus de 3 décimales)
  assert.throws(() => quoteFromLines([line("0.0025")], "0", "z"), MoneyError);
});

test("somme exacte de nombreuses lignes : aucune dérive de flottant (200 lignes à 19,90)", () => {
  const q = quoteFromLines(Array.from({ length: 200 }, (_, i) => line("19.90", 1, i + 1)), "7", "z");
  assert.equal(q.productsSubtotalMillimes, 3_980_000);
  assert.equal(q.advanceMillimes, 796_000);
  assert.equal(q.dueAtDeliveryMillimes, 3_184_000 + 7_000);
});

test("montants limites : très petit refusé (avance nulle), plus petit valide, très grand exact", () => {
  assert.throws(() => quoteFromLines([line("0.002")], "0", "z"), MoneyError, "avance arrondie à 0 : refusée");
  assert.equal(quoteFromLines([line("0.003")], "0", "z").advanceMillimes, 1);
  const big = quoteFromLines([line("99999.999", 100)], "15", "z");
  assert.equal(big.productsSubtotalMillimes, 9_999_999_900);
  assert.equal(big.advanceMillimes, 1_999_999_980);
  assert.equal(big.advanceMillimes + big.dueAtDeliveryMillimes, big.totalMillimes);
});

// ── Remises ───────────────────────────────────────────────────────────────
test("remise à montant fixe : l'avance porte sur les produits APRÈS remise ; la remise s'affiche", () => {
  const q = quoteFromLines([line("100")], "8", "z", "10");
  assert.equal(q.discountMillimes, 10_000);
  assert.equal(q.productsSubtotalMillimes, 90_000);
  assert.equal(q.advanceMillimes, 18_000);
  assert.equal(q.dueAtDeliveryMillimes, 72_000 + 8_000);
  assert.equal(q.totalMillimes, 98_000);
});

test("remise en pourcentage convertie en montant, puis arrondie une seule fois", () => {
  // 10 % de 79,90 = 7,990 → produits 71,910 → avance 14,382
  const q = quoteFromLines([line("79.90")], "7", "z", "7.990");
  assert.equal(q.productsSubtotalMillimes, 71_910);
  assert.equal(q.advanceMillimes, 14_382);
  assert.equal(strip(formatMoney(q.advanceMillimes, "fr")), "14,382 DT");
});

test("remise égale au total des produits : avance nulle refusée ; remise supérieure refusée", () => {
  assert.throws(() => quoteFromLines([line("50")], "7", "z", "50"), MoneyError);
  assert.throws(() => quoteFromLines([line("50")], "7", "z", "60"), MoneyError);
});

// ── Formats FR / AR ───────────────────────────────────────────────────────
test("formats : 2 décimales si le millime est nul, 3 sinon ; unités DT et د.ت ; chiffres latins", () => {
  assert.equal(formatNumber(3_980), "3,98");
  assert.equal(formatNumber(14_382), "14,382");
  assert.equal(formatNumber(99_000), "99,00");
  assert.equal(formatNumber(1), "0,001");
  assert.equal(formatNumber(0), "0,00");
  assert.equal(strip(formatMoney(19_800, "fr")), "19,80 DT");
  assert.equal(strip(formatMoney(19_800, "ar")), "19,80 د.ت");
  assert.match(formatMoney(19_800, "ar"), /^⁨.*⁩$/, "montant isolé pour le texte bidirectionnel");
  assert.doesNotMatch(formatMoney(19_800, "ar"), /[٠-٩]/, "pas de chiffres arabes-indiens");
});

// ── États de paiement visibles par le client ──────────────────────────────
const NOW = new Date("2026-12-13T12:00:00Z");
const future = new Date(NOW.getTime() + 600_000);
const past = new Date(NOW.getTime() - 600_000);
const tx = (status: string, extra: Partial<{ id: number; amountMillimes: number; refundedMillimes: number }> = {}) =>
  ({ id: 1, status, amountMillimes: 20_000, refundedMillimes: 0, ...extra });

const CASES: Array<[string, CustomerPaymentState, Parameters<typeof deriveCustomerPaymentState>[0]]> = [
  ["avance en attente", "awaiting", { orderStatus: "AWAITING_ADVANCE", deadline: future, now: NOW, advanceTxs: [tx("pending")], refunds: [] }],
  ["aucune transaction encore", "awaiting", { orderStatus: "AWAITING_ADVANCE", deadline: future, now: NOW, advanceTxs: [], refunds: [] }],
  ["en cours de traitement", "processing", { orderStatus: "AWAITING_ADVANCE", deadline: future, now: NOW, advanceTxs: [tx("processing")], refunds: [] }],
  ["paiement réussi", "confirmed", { orderStatus: "CONFIRMED", deadline: null, now: NOW, advanceTxs: [tx("paid")], refunds: [] }],
  ["paiement réussi, commande déjà livrée", "confirmed", { orderStatus: "DELIVERED", deadline: null, now: NOW, advanceTxs: [tx("paid")], refunds: [] }],
  ["paiement échoué", "failed", { orderStatus: "AWAITING_ADVANCE", deadline: future, now: NOW, advanceTxs: [tx("failed")], refunds: [] }],
  ["nouvel essai après échec", "awaiting", { orderStatus: "AWAITING_ADVANCE", deadline: future, now: NOW, advanceTxs: [tx("failed", { id: 1 }), tx("pending", { id: 2 })], refunds: [] }],
  ["délai dépassé", "expired", { orderStatus: "AWAITING_ADVANCE", deadline: past, now: NOW, advanceTxs: [tx("pending")], refunds: [] }],
  ["commande annulée sans paiement", "cancelled", { orderStatus: "CANCELLED", deadline: null, now: NOW, advanceTxs: [tx("cancelled")], refunds: [] }],
  ["commande annulée, avance payée, aucune décision", "cancelled", { orderStatus: "CANCELLED", deadline: null, now: NOW, advanceTxs: [tx("paid")], refunds: [] }],
  ["remboursement en cours", "refund_pending", { orderStatus: "CANCELLED", deadline: null, now: NOW, advanceTxs: [tx("paid")], refunds: [{ status: "pending", amountMillimes: 20_000 }] }],
  ["remboursement partiel effectué", "partially_refunded", { orderStatus: "CANCELLED", deadline: null, now: NOW, advanceTxs: [tx("partially_refunded", { refundedMillimes: 5_000 })], refunds: [{ status: "succeeded", amountMillimes: 5_000 }] }],
  ["remboursement effectué", "refunded", { orderStatus: "CANCELLED", deadline: null, now: NOW, advanceTxs: [tx("refunded", { refundedMillimes: 20_000 })], refunds: [{ status: "succeeded", amountMillimes: 20_000 }] }],
];
for (const [label, expected, input] of CASES) {
  test(`état client : ${label} → ${expected}`, () => assert.equal(deriveCustomerPaymentState(input), expected));
}

test("AUCUN succès sans paiement vérifié : « confirmed » exige une transaction payée, quel que soit le statut de la commande", () => {
  const statuses = ["AWAITING_ADVANCE", "PENDING", "CONFIRMED", "PREPARING", "SHIPPED", "DELIVERED", "CANCELLED", "RETURNED"] as const;
  const noPaid = [[], [tx("pending")], [tx("processing")], [tx("failed")], [tx("cancelled")]];
  for (const orderStatus of statuses) {
    for (const advanceTxs of noPaid) {
      const s = deriveCustomerPaymentState({ orderStatus, deadline: future, now: NOW, advanceTxs, refunds: [] });
      assert.notEqual(s, "confirmed", `${orderStatus} sans transaction payée ne doit jamais être « confirmed »`);
    }
  }
});

test("une échéance dépassée n'efface pas un paiement déjà vérifié", () => {
  assert.equal(deriveCustomerPaymentState({ orderStatus: "CONFIRMED", deadline: past, now: NOW, advanceTxs: [tx("paid")], refunds: [] }), "confirmed");
});

// ── Textes : complétude FR/AR ─────────────────────────────────────────────
function leaves(o: unknown, path = ""): [string, unknown][] {
  if (typeof o === "function" || typeof o === "string") return [[path, o]];
  if (Array.isArray(o)) return o.flatMap((v, i) => leaves(v, `${path}[${i}]`));
  if (o && typeof o === "object") return Object.entries(o).flatMap(([k, v]) => leaves(v, path ? `${path}.${k}` : k));
  return [[path, o]];
}

test("textes : FR et AR ont exactement les mêmes clés, aucune chaîne vide", () => {
  const fr = leaves(ADVANCE_TEXT.fr), ar = leaves(ADVANCE_TEXT.ar);
  assert.deepEqual(fr.map(([k]) => k), ar.map(([k]) => k));
  for (const [k, v] of [...fr, ...ar]) {
    if (typeof v === "string") assert.ok(v.trim().length > 0, `chaîne vide : ${k}`);
  }
});

test("textes : les 9 états sont définis dans les deux langues ; l'arabe contient de l'arabe", () => {
  const states: CustomerPaymentState[] = ["awaiting", "processing", "confirmed", "failed", "expired", "cancelled", "refund_pending", "partially_refunded", "refunded"];
  for (const lang of ["fr", "ar"] as const) {
    for (const s of states) {
      const st = ADVANCE_TEXT[lang].status[s];
      assert.ok(st && st.title && st.body({ time: "10:00" }), `${lang}/${s}`);
    }
  }
  for (const s of states) assert.match(ADVANCE_TEXT.ar.status[s].title, /[؀-ۿ]/);
  assert.match(ADVANCE_TEXT.ar.advance.rule, /[؀-ۿ]/);
});

test("textes : seul l'état « confirmed » annonce un succès de paiement ; les autres ne prétendent jamais « confirmé »", () => {
  const forbidden = /(commande confirmée|paiement vérifié|تم التحقق|الطلبية مؤكّدة)/i;
  for (const lang of ["fr", "ar"] as const) {
    for (const [s, st] of Object.entries(ADVANCE_TEXT[lang].status)) {
      if (s === "confirmed") continue;
      assert.doesNotMatch(`${st.title} ${st.body({})}`, forbidden, `${lang}/${s} ne doit pas annoncer de succès`);
    }
  }
});

test("textes : la règle des 20 %, du solde à la livraison et de la vérification serveur est énoncée clairement", () => {
  const fr = ADVANCE_TEXT.fr;
  assert.match(fr.advance.rule, /20 %/);
  assert.match(fr.advance.rule, /hors|pas comptée/);
  assert.match(fr.explainer.points[1], /vérification par notre serveur/);
  assert.match(fr.explainer.points[1], /ne suffit pas/);
  assert.match(fr.explainer.points[2], /livreur/);
  assert.match(fr.explainer.points[3]("88,00 DT"), /exactement 88,00 DT/);
  assert.match(ADVANCE_TEXT.ar.explainer.points[1], /20|التحقق/);
});

test("textes : aucune promesse de remboursement ni clause juridique non validée", () => {
  const risky = /(non remboursable|remboursé automatiquement|sera remboursé|غير قابل للاسترجاع|سيتم استرجاع)/i;
  for (const lang of ["fr", "ar"] as const) {
    for (const st of Object.values(ADVANCE_TEXT[lang].status)) {
      assert.doesNotMatch(`${st.title} ${st.body({})}`, risky);
    }
  }
});
