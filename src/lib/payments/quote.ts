/**
 * quote.ts — devis de commande calculé par le SERVEUR (montants exacts en millimes).
 * L'interface n'affiche que ce que ce module renvoie : le navigateur ne calcule et n'envoie jamais de montant.
 */
import { inArray } from "drizzle-orm";
import { db } from "@/db";
import { products } from "@/db/schema";
import { calculateDeliveryFee } from "@/lib/delivery";
import { ADVANCE_PERCENT, computeOrderAmounts, MoneyError, parseTnd, type LineInput } from "@/lib/money";

export interface QuoteLine {
  productId: number;
  name: string;
  unitPriceMillimes: number;
  quantity: number;
  lineTotalMillimes: number;
}

export interface Quote {
  currency: "TND";
  advancePercent: number;
  lines: QuoteLine[];
  /** sous-total produits APRÈS remises, hors livraison */
  productsSubtotalMillimes: number;
  discountMillimes: number;
  deliveryFeeMillimes: number;
  deliveryZone: string;
  totalMillimes: number;
  advanceMillimes: number;
  productsBalanceMillimes: number;
  /** à payer au livreur si l'avance est payée = solde produits + livraison */
  dueAtDeliveryMillimes: number;
}

/** Cœur pur du devis (sans base de données) : testé seul. */
export function quoteFromLines(
  lines: { productId: number; name: string; unitPrice: string; quantity: number }[],
  deliveryFee: string | number,
  deliveryZone: string,
  discount: string | number = 0
): Quote {
  const inputs: LineInput[] = lines.map((l) => ({ unitPrice: l.unitPrice, quantity: l.quantity }));
  const a = computeOrderAmounts(inputs, deliveryFee, discount);
  if (a.advance <= 0) throw new MoneyError("Avance nulle : montant de commande trop faible");
  return {
    currency: "TND",
    advancePercent: ADVANCE_PERCENT,
    lines: lines.map((l) => ({
      productId: l.productId,
      name: l.name,
      unitPriceMillimes: parseTnd(l.unitPrice),
      quantity: l.quantity,
      lineTotalMillimes: parseTnd(l.unitPrice) * l.quantity,
    })),
    productsSubtotalMillimes: a.productsSubtotal,
    discountMillimes: parseTnd(discount),
    deliveryFeeMillimes: a.deliveryFee,
    deliveryZone,
    totalMillimes: a.total,
    advanceMillimes: a.advance,
    productsBalanceMillimes: a.productsBalance,
    dueAtDeliveryMillimes: a.dueAtDelivery,
  };
}

export type QuoteResult =
  | { ok: true; quote: Quote }
  | { ok: false; code: "EMPTY" | "UNAVAILABLE" | "INVALID"; error: string; unavailable?: number[] };

export async function buildQuote(input: { items: { productId: number; quantity: number }[]; city: string }): Promise<QuoteResult> {
  if (input.items.length === 0) return { ok: false, code: "EMPTY", error: "Le panier est vide" };
  const ids = [...new Set(input.items.map((i) => i.productId))];
  const rows = await db.select().from(products).where(inArray(products.id, ids));
  const byId = new Map(rows.map((r) => [r.id, r]));

  const unavailable: number[] = [];
  const lines: { productId: number; name: string; unitPrice: string; quantity: number }[] = [];
  for (const it of input.items) {
    const p = byId.get(it.productId);
    if (!p || !p.active || p.stock < it.quantity) { unavailable.push(it.productId); continue; }
    lines.push({ productId: p.id, name: p.name, unitPrice: p.price, quantity: it.quantity });
  }
  if (unavailable.length > 0) {
    return { ok: false, code: "UNAVAILABLE", error: "Certains articles ne sont plus disponibles", unavailable };
  }

  const delivery = calculateDeliveryFee(input.city);
  try {
    return { ok: true, quote: quoteFromLines(lines, delivery.fee, delivery.zone, 0) };
  } catch {
    return { ok: false, code: "INVALID", error: "Montants invalides" };
  }
}
