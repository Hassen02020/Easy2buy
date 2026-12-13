/**
 * track.ts — construction de la réponse de suivi de commande (commune aux deux modes d'accès).
 */
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { orderItems, orders } from "@/db/schema";
import { maskName } from "@/lib/order-access";
import { getCustomerPaymentView } from "@/lib/payments/customer-view";

const STATUS_STEPS = ["PENDING", "CONFIRMED", "PREPARING", "SHIPPED", "DELIVERED"] as const;

type OrderRow = typeof orders.$inferSelect;

/**
 * @param full true = accès par jeton (nom complet, facture possible) ;
 *             false = accès par téléphone (nom masqué, jamais de facture).
 */
export async function buildTrackPayload(order: OrderRow, full: boolean) {
  // Vue de paiement (avance de 20 %) : uniquement pour l'accès complet par jeton, jamais via le simple téléphone
  const payment = full ? await getCustomerPaymentView(order) : null;

  if (order.status === "CANCELLED" || order.status === "RETURNED") {
    return { id: order.id, status: order.status, createdAt: order.createdAt, items: [], cancelled: true, payment };
  }

  const items = await db
    .select({
      productName: orderItems.productName,
      unitPrice: orderItems.unitPrice,
      quantity: orderItems.quantity,
      lineTotal: orderItems.lineTotal,
    })
    .from(orderItems)
    .where(eq(orderItems.orderId, order.id));

  const canInvoice =
    order.paymentStatus === "FULLY_PAID" ||
    (order.status === "DELIVERED" && order.paymentMethod === "CASH_ON_DELIVERY");

  return {
    id: order.id,
    customerName: full ? order.customerName : maskName(order.customerName),
    customerCity: order.customerCity,
    subtotal: order.subtotal,
    deliveryFee: order.deliveryFee,
    total: order.total,
    status: order.status,
    paymentStatus: order.paymentStatus,
    paymentMethod: order.paymentMethod,
    advanceAmount: order.advanceAmount,
    remainingAmount: order.remainingAmount,
    paidAt: order.paidAt,
    createdAt: order.createdAt,
    items,
    currentStep: STATUS_STEPS.indexOf(order.status as (typeof STATUS_STEPS)[number]),
    totalSteps: STATUS_STEPS.length,
    // La facture n'est proposée qu'avec le jeton d'accès (jamais via le simple téléphone).
    canPrintInvoice: full && canInvoice,
    payment,
  };
}
