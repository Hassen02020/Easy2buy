/**
 * money.ts — montants exacts en TND, représentés en MILLIMES (entiers).
 * 1 TND = 1 000 millimes. Aucun calcul flottant : les décimaux sont lus depuis du texte.
 *
 * Règle commerciale Easy2Buy (avance de 20 %) :
 *   avance            = 20 % × sous-total produits APRÈS remises, HORS frais de livraison
 *   solde produits    = sous-total produits − avance
 *   à payer livraison = solde produits + frais de livraison
 * L'arrondi se fait au millime, à la valeur la plus proche (0,5 vers le haut). Pour tout prix exprimé
 * au centime (0,01 TND) le résultat est exact, sans arrondi.
 */

export type Millimes = number; // entier signé, |valeur| < 2^53

export const ADVANCE_PERCENT = 20;
export const CURRENCY = "TND";

export class MoneyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MoneyError";
  }
}

/** Lit un montant décimal fourni en TEXTE (« 19.90 », « 19,900 », « 99 ») sans passer par un flottant. */
export function parseTnd(input: string | number | bigint): Millimes {
  if (typeof input === "number") {
    if (!Number.isFinite(input)) throw new MoneyError("Montant non fini");
    // Un nombre JS est déjà approché : on le réécrit avec 3 décimales maximum puis on le relit comme texte.
    input = input.toFixed(3);
  }
  const text = String(input).trim().replace(",", ".");
  const m = /^(-)?(\d+)(?:\.(\d{1,3}))?$/.exec(text);
  if (!m) throw new MoneyError(`Montant invalide : « ${String(input)} »`);
  const sign = m[1] ? -1 : 1;
  const whole = Number(m[2]);
  const frac = Number((m[3] ?? "").padEnd(3, "0"));
  const value = sign * (whole * 1000 + frac);
  if (!Number.isSafeInteger(value)) throw new MoneyError("Montant trop grand");
  return value;
}

/** « 19.900 » — chaîne décimale à 3 chiffres, pour la base (numeric(10,3)) et les échanges. */
export function toDecimalString(m: Millimes): string {
  const sign = m < 0 ? "-" : "";
  const abs = Math.abs(m);
  return `${sign}${Math.floor(abs / 1000)}.${String(abs % 1000).padStart(3, "0")}`;
}

/** Affichage client : « 19,90 DT » (2 décimales si le millime est nul, sinon 3). */
export function formatDt(m: Millimes): string {
  const sign = m < 0 ? "-" : "";
  const abs = Math.abs(m);
  const whole = Math.floor(abs / 1000);
  const milli = abs % 1000;
  const frac = milli % 10 === 0 ? String(milli / 10).padStart(2, "0") : String(milli).padStart(3, "0");
  return `${sign}${whole},${frac} DT`;
}

/** pourcentage entier d'un montant, arrondi au millime le plus proche (0,5 vers le haut pour les positifs). */
export function percentOf(amount: Millimes, percent: number): Millimes {
  if (!Number.isInteger(percent) || percent < 0 || percent > 100) throw new MoneyError("Pourcentage invalide");
  if (amount < 0) throw new MoneyError("Montant négatif");
  // amount × percent / 100, arrondi : (amount × percent + 50) div 100, en entiers
  const scaled = amount * percent;
  if (!Number.isSafeInteger(scaled)) throw new MoneyError("Montant trop grand");
  return Math.floor((scaled + 50) / 100);
}

export interface OrderAmounts {
  /** somme des lignes après remises, hors livraison */
  productsSubtotal: Millimes;
  deliveryFee: Millimes;
  /** total de la commande = produits + livraison */
  total: Millimes;
  /** avance exigée en ligne = 20 % des produits */
  advance: Millimes;
  /** produits restant dus après l'avance */
  productsBalance: Millimes;
  /** à encaisser à la livraison si l'avance est payée = solde produits + livraison */
  dueAtDelivery: Millimes;
}

export interface LineInput {
  unitPrice: string | number;
  quantity: number;
  /** remise sur la ligne, en TND, déjà calculée côté serveur (facultatif) */
  discount?: string | number;
}

/**
 * Calcule tous les montants d'une commande à partir de lignes et de la livraison.
 * @param orderDiscount remise globale en TND (coupon à montant fixe), appliquée une seule fois
 */
export function computeOrderAmounts(
  lines: LineInput[],
  deliveryFee: string | number,
  orderDiscount: string | number = 0
): OrderAmounts {
  let subtotal = 0;
  for (const l of lines) {
    if (!Number.isInteger(l.quantity) || l.quantity < 1) throw new MoneyError("Quantité invalide");
    const unit = parseTnd(l.unitPrice);
    if (unit < 0) throw new MoneyError("Prix négatif");
    const lineDiscount = l.discount === undefined ? 0 : parseTnd(l.discount);
    const line = unit * l.quantity - lineDiscount;
    if (line < 0) throw new MoneyError("Remise supérieure au montant de la ligne");
    subtotal += line;
  }
  const globalDiscount = parseTnd(orderDiscount);
  if (globalDiscount < 0 || globalDiscount > subtotal) throw new MoneyError("Remise invalide");
  const productsSubtotal = subtotal - globalDiscount;
  const fee = parseTnd(deliveryFee);
  if (fee < 0) throw new MoneyError("Frais de livraison négatifs");

  const advance = percentOf(productsSubtotal, ADVANCE_PERCENT);
  const productsBalance = productsSubtotal - advance;
  return {
    productsSubtotal,
    deliveryFee: fee,
    total: productsSubtotal + fee,
    advance,
    productsBalance,
    dueAtDelivery: productsBalance + fee,
  };
}

/** Remise en pourcentage sur un montant, arrondie au millime le plus proche. */
export function discountByPercent(amount: Millimes, percent: number): Millimes {
  return percentOf(amount, percent);
}
