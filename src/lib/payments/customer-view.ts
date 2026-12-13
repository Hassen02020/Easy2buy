/**
 * customer-view.ts — état de paiement tel que le CLIENT doit le voir.
 * Dérivé exclusivement de données vérifiées côté serveur (commande, transactions, remboursements) :
 * un succès n'est affiché que si une avance est réellement « payée » dans les transactions.
 * Le statut de paiement est indépendant du statut de livraison de la commande.
 */
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { paymentTransactions, refunds } from "@/db/schema";
import type { orders, OrderStatus } from "@/db/schema";
import { ADVANCE_PERCENT, parseTnd } from "@/lib/money";

export type CustomerPaymentState =
  | "awaiting"            // avance en attente
  | "processing"          // paiement en cours de traitement par le prestataire
  | "confirmed"           // paiement réussi ET vérifié : commande confirmée
  | "failed"              // paiement échoué
  | "expired"             // délai dépassé
  | "cancelled"           // commande annulée
  | "refund_pending"      // remboursement en cours
  | "partially_refunded"
  | "refunded";

export interface TxLite { id: number; status: string; amountMillimes: number; refundedMillimes: number }
export interface RefundLite { status: string; amountMillimes: number }

export function deriveCustomerPaymentState(i: {
  orderStatus: OrderStatus;
  deadline: Date | null;
  now: Date;
  advanceTxs: TxLite[];
  refunds: RefundLite[];
}): CustomerPaymentState {
  const paidTxs = i.advanceTxs.filter((t) => ["paid", "partially_refunded", "refunded"].includes(t.status));
  const hasPaid = paidTxs.length > 0;
  const paidTotal = paidTxs.reduce((s, t) => s + t.amountMillimes, 0);
  const refundedTotal = paidTxs.reduce((s, t) => s + t.refundedMillimes, 0);
  const refundPending = i.refunds.some((r) => r.status === "pending");

  if (hasPaid && refundPending) return "refund_pending";
  if (hasPaid && refundedTotal > 0) return refundedTotal >= paidTotal ? "refunded" : "partially_refunded";

  if (i.orderStatus === "CANCELLED") return "cancelled";

  if (i.orderStatus === "AWAITING_ADVANCE") {
    if (i.deadline && i.deadline.getTime() < i.now.getTime()) return "expired";
    const latest = [...i.advanceTxs].sort((a, b) => b.id - a.id)[0];
    if (latest?.status === "processing") return "processing";
    if (latest?.status === "failed") return "failed";
    return "awaiting";
  }
  return hasPaid ? "confirmed" : "awaiting";
}

export interface CustomerPaymentView {
  model: "ADVANCE_20";
  state: CustomerPaymentState;
  advancePercent: number;
  productsSubtotalMillimes: number;
  deliveryFeeMillimes: number;
  totalMillimes: number;
  advanceRequiredMillimes: number;
  /** avance réellement reçue et vérifiée, nette des remboursements */
  advanceReceivedMillimes: number;
  /** montant que le client remettra au livreur */
  dueAtDeliveryMillimes: number;
  deadline: string | null;
}

type OrderRow = typeof orders.$inferSelect;

/** null pour une commande historique (paiement intégral à la livraison) : aucune vue d'avance. */
export async function getCustomerPaymentView(order: OrderRow): Promise<CustomerPaymentView | null> {
  if (order.paymentModel !== "ADVANCE_20") return null;

  const txs = await db.select().from(paymentTransactions)
    .where(and(eq(paymentTransactions.orderId, order.id), inArray(paymentTransactions.kind, ["ADVANCE", "BALANCE"])));
  const advanceTxs: TxLite[] = txs.filter((t) => t.kind === "ADVANCE")
    .map((t) => ({ id: t.id, status: t.status, amountMillimes: t.amountMillimes, refundedMillimes: t.refundedMillimes }));
  const rf = await db.select().from(refunds).where(eq(refunds.orderId, order.id));

  const state = deriveCustomerPaymentState({
    orderStatus: order.status, deadline: order.advanceDeadlineAt, now: new Date(),
    advanceTxs, refunds: rf.map((r) => ({ status: r.status, amountMillimes: r.amountMillimes })),
  });

  const total = parseTnd(order.total);
  const required = parseTnd(order.advanceRequired);
  const received = advanceTxs
    .filter((t) => ["paid", "partially_refunded", "refunded"].includes(t.status))
    .reduce((s, t) => s + t.amountMillimes - t.refundedMillimes, 0);
  const balanceCollected = txs.filter((t) => t.kind === "BALANCE" && t.status === "paid").reduce((s, t) => s + t.amountMillimes, 0);

  const closed = state === "cancelled" || state === "refunded" || state === "expired";
  const dueAtDelivery = closed
    ? 0
    : received > 0
      ? Math.max(0, total - received - balanceCollected)
      : Math.max(0, total - required); // avance pas encore reçue : ce qui restera dû APRÈS l'avance

  return {
    model: "ADVANCE_20",
    state,
    advancePercent: ADVANCE_PERCENT,
    productsSubtotalMillimes: parseTnd(order.subtotal),
    deliveryFeeMillimes: parseTnd(order.deliveryFee),
    totalMillimes: total,
    advanceRequiredMillimes: required,
    advanceReceivedMillimes: received,
    dueAtDeliveryMillimes: dueAtDelivery,
    deadline: order.advanceDeadlineAt ? order.advanceDeadlineAt.toISOString() : null,
  };
}
