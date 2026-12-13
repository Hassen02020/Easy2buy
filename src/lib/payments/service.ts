/**
 * service.ts — cœur des paiements Easy2Buy (avance de 20 % en ligne, solde à la livraison).
 *
 * Principes (tous couverts par tests/payments.e2e.test.ts) :
 *  - une commande n'est confirmée QUE par une notification serveur authentifiée du prestataire ;
 *  - le statut de paiement (transactions) est indépendant du statut de livraison (commande) ;
 *  - montants en millimes (entiers) ; montant et devise de la notification comparés à ceux attendus ;
 *  - idempotence : notification déjà vue → aucun effet ; clés d'idempotence sur transactions et remboursements ;
 *  - un paiement tardif, doublon ou d'un montant inattendu n'est jamais ignoré : il est enregistré et la
 *    commande est SIGNALÉE (needs_payment_review) pour une décision humaine ;
 *  - le livreur n'encaisse que le montant restant dû, calculé côté serveur, une seule fois.
 */
import { createHash } from "node:crypto";
import { and, eq, inArray, sql } from "drizzle-orm";
import { db, withTransaction } from "@/db";
import { auditLog, orderItems, orders, paymentEvents, paymentTransactions, products, refunds } from "@/db/schema";
import type { OrderStatus } from "@/db/schema";
import { getProvider } from "./providers";
import { parseTnd, toDecimalString } from "@/lib/money";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export class PaymentServiceError extends Error {
  constructor(message: string, public readonly code: string) {
    super(message);
    this.name = "PaymentServiceError";
  }
}

const ADVANCE_DEADLINE_MINUTES = 30;
export const advanceDeadline = (from = new Date()) => new Date(from.getTime() + ADVANCE_DEADLINE_MINUTES * 60_000);

const PROVIDER_TO_METHOD: Record<string, "D17" | "FLOUCI" | "ONLINE"> = { d17: "D17", flouci: "FLOUCI" };

async function lockOrder(tx: Tx, orderId: number) {
  const [o] = await tx.select().from(orders).where(eq(orders.id, orderId)).for("update");
  return o;
}

async function audit(tx: Tx, orderId: number, status: OrderStatus, note: string, staff?: { id: number | null; name: string } | null, from?: OrderStatus) {
  await tx.insert(auditLog).values({
    orderId,
    staffId: staff?.id || null, // 0 ou null = système
    staffName: staff?.name ?? "système",
    fromStatus: from ?? status,
    toStatus: status,
    note,
  });
}

function flagReview(reason: string) {
  return { needsPaymentReview: true, paymentReviewReason: reason, updatedAt: new Date() };
}

// ─────────────────────────────────────────────────────────────────────────────
// 1. Création de la transaction d'avance
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Crée (ou retrouve) la transaction d'avance d'une commande « en attente d'avance » et demande au prestataire
 * de préparer le paiement. Idempotent : un nouvel appel renvoie la tentative en cours.
 * Refuse si une avance est déjà payée (protection contre le double paiement).
 */
export async function startAdvancePayment(orderId: number, providerCode: string) {
  const provider = getProvider(providerCode);
  if (!provider) throw new PaymentServiceError("Moyen de paiement indisponible", "PROVIDER_UNAVAILABLE");

  const txRow = await withTransaction(async (tx) => {
    const order = await lockOrder(tx, orderId);
    if (!order) throw new PaymentServiceError("Commande introuvable", "ORDER_NOT_FOUND");
    if (order.paymentModel !== "ADVANCE_20") throw new PaymentServiceError("Cette commande n'a pas d'avance en ligne", "NOT_ADVANCE_ORDER");
    if (order.status !== "AWAITING_ADVANCE") throw new PaymentServiceError("La commande n'attend plus d'avance", "NOT_AWAITING_ADVANCE");
    if (order.advanceDeadlineAt && order.advanceDeadlineAt.getTime() < Date.now()) {
      throw new PaymentServiceError("Le délai de paiement de l'avance est dépassé", "DEADLINE_PASSED");
    }

    const existing = await tx.select().from(paymentTransactions)
      .where(and(eq(paymentTransactions.orderId, orderId), eq(paymentTransactions.kind, "ADVANCE")));
    if (existing.some((t) => t.status === "paid" || t.status === "partially_refunded")) {
      throw new PaymentServiceError("L'avance est déjà payée", "ALREADY_PAID");
    }
    const inflight = existing.find((t) => t.status === "pending" || t.status === "processing");
    if (inflight && inflight.providerCode === providerCode) return { row: inflight, created: false };
    if (inflight) {
      // changement de moyen de paiement : l'ancienne tentative est annulée côté Easy2Buy (si le prestataire
      // encaisse quand même plus tard, la notification tardive sera détectée et signalée)
      await tx.update(paymentTransactions).set({ status: "cancelled", updatedAt: new Date() }).where(eq(paymentTransactions.id, inflight.id));
    }

    const amount = parseTnd(order.advanceRequired);
    if (amount <= 0) throw new PaymentServiceError("Montant d'avance invalide", "INVALID_AMOUNT");
    const attempt = existing.length + 1;
    const [row] = await tx.insert(paymentTransactions).values({
      orderId,
      kind: "ADVANCE",
      providerCode,
      status: "pending",
      amountMillimes: amount,
      currency: "TND",
      idempotencyKey: `advance:${orderId}:${attempt}`,
    }).returning();
    return { row, created: true };
  });

  if (!txRow.created && txRow.row.providerReference) return txRow.row;

  // Appel prestataire HORS transaction base (réseau)
  const created = await provider.createPayment({
    transactionId: txRow.row.id,
    orderId,
    amountMillimes: txRow.row.amountMillimes,
    currency: "TND",
  });
  const [updated] = await db.update(paymentTransactions)
    .set({ providerReference: created.providerReference, updatedAt: new Date() })
    .where(eq(paymentTransactions.id, txRow.row.id))
    .returning();
  return { ...updated, redirectUrl: created.redirectUrl };
}

// ─────────────────────────────────────────────────────────────────────────────
// 2. Notification serveur du prestataire
// ─────────────────────────────────────────────────────────────────────────────

export interface NotificationResult {
  httpStatus: number;
  outcome: string;
}

const hash = (s: string) => createHash("sha256").update(s).digest("hex");

export async function applyProviderNotification(providerCode: string, rawBody: string, headers: Headers): Promise<NotificationResult> {
  const provider = getProvider(providerCode);
  if (!provider) return { httpStatus: 404, outcome: "provider_unavailable" };

  const parsed = provider.verifyNotification(rawBody, headers);
  if (!parsed) {
    // Notification falsifiée ou illisible : journalisée, jamais appliquée
    await db.insert(paymentEvents).values({
      providerCode, providerEventId: `rejected:${hash(rawBody)}`, eventType: "unknown",
      signatureValid: false, outcome: "rejected_signature", payloadHash: hash(rawBody),
    }).onConflictDoNothing();
    return { httpStatus: 401, outcome: "rejected_signature" };
  }

  return withTransaction(async (tx) => {
    // Idempotence : un événement déjà vu n'a aucun effet
    const [ev] = await tx.insert(paymentEvents).values({
      providerCode, providerEventId: parsed.eventId, eventType: parsed.type, signatureValid: true,
      amountMillimes: parsed.amountMillimes, currency: parsed.currency, outcome: "received", payloadHash: hash(rawBody),
    }).onConflictDoNothing().returning();
    if (!ev) return { httpStatus: 200, outcome: "duplicate" };

    const finish = async (outcome: string, transactionId?: number): Promise<NotificationResult> => {
      await tx.update(paymentEvents).set({ outcome, transactionId: transactionId ?? null }).where(eq(paymentEvents.id, ev.id));
      return { httpStatus: 200, outcome };
    };

    const [t0] = await tx.select().from(paymentTransactions)
      .where(and(eq(paymentTransactions.providerCode, providerCode), eq(paymentTransactions.providerReference, parsed.providerReference)));
    if (!t0) return finish("unknown_transaction");
    if (t0.kind !== "ADVANCE") return finish("ignored_not_advance", t0.id);

    const order = await lockOrder(tx, t0.orderId);
    // relecture après verrou
    const [t] = await tx.select().from(paymentTransactions).where(eq(paymentTransactions.id, t0.id)).for("update");

    switch (parsed.type) {
      case "payment.processing": {
        if (t.status === "pending") await tx.update(paymentTransactions).set({ status: "processing", updatedAt: new Date() }).where(eq(paymentTransactions.id, t.id));
        return finish("processing", t.id);
      }
      case "payment.failed":
      case "payment.cancelled": {
        // Un échec ne « dépaye » jamais une transaction déjà payée
        if (t.status === "paid" || t.status === "partially_refunded" || t.status === "refunded") return finish("ignored_after_paid", t.id);
        if (t.status === "pending" || t.status === "processing") {
          await tx.update(paymentTransactions)
            .set({ status: parsed.type === "payment.failed" ? "failed" : "cancelled", updatedAt: new Date() })
            .where(eq(paymentTransactions.id, t.id));
        }
        return finish(parsed.type === "payment.failed" ? "failed" : "cancelled", t.id);
      }
      case "payment.succeeded": {
        if (t.status === "paid" || t.status === "partially_refunded" || t.status === "refunded") return finish("duplicate_success", t.id);

        // Vérification du montant et de la devise AVANT toute écriture « payé »
        if (parsed.currency !== "TND" || parsed.amountMillimes !== t.amountMillimes) {
          await tx.update(orders).set(flagReview(`écart de montant : reçu ${parsed.amountMillimes} ${parsed.currency}, attendu ${t.amountMillimes} TND (millimes)`)).where(eq(orders.id, order.id));
          await audit(tx, order.id, order.status, `Notification de paiement refusée : montant ou devise inattendu (reçu ${parsed.amountMillimes} ${parsed.currency}, attendu ${t.amountMillimes} millimes TND)`);
          return finish("amount_mismatch", t.id);
        }

        // Une autre avance est-elle déjà payée ? → doublon d'encaissement
        const others = await tx.select().from(paymentTransactions).where(and(
          eq(paymentTransactions.orderId, order.id), eq(paymentTransactions.kind, "ADVANCE"),
          inArray(paymentTransactions.status, ["paid", "partially_refunded"])));
        const wasLive = t.status === "pending" || t.status === "processing";

        // L'argent EST reçu : la transaction passe à payée dans tous les cas (on ne ment pas sur les faits)
        await tx.update(paymentTransactions).set({ status: "paid", paidAt: new Date(), updatedAt: new Date() }).where(eq(paymentTransactions.id, t.id));

        if (others.length > 0) {
          await tx.update(orders).set(flagReview("double paiement de l'avance : remboursement d'un des deux paiements à décider")).where(eq(orders.id, order.id));
          await audit(tx, order.id, order.status, `Double paiement d'avance détecté (transaction #${t.id}) : à rembourser`);
          return finish("double_payment", t.id);
        }

        if (order.status === "AWAITING_ADVANCE") {
          const paidDecimal = toDecimalString(t.amountMillimes);
          const remaining = parseTnd(order.total) - t.amountMillimes;
          await tx.update(orders).set({
            status: "CONFIRMED",
            paymentStatus: "PARTIAL_PAID",
            paymentMethod: PROVIDER_TO_METHOD[providerCode] ?? "ONLINE",
            advanceAmount: paidDecimal,
            remainingAmount: toDecimalString(remaining),
            paymentRef: t.providerReference,
            advanceDeadlineAt: null,
            updatedAt: new Date(),
          }).where(eq(orders.id, order.id));
          await audit(tx, order.id, "CONFIRMED", `Avance de ${paidDecimal} TND vérifiée côté serveur (${providerCode}) : commande confirmée`, null, "AWAITING_ADVANCE");
          return finish(wasLive ? "applied" : "applied_after_cancel_attempt", t.id);
        }

        // Paiement reçu alors que la commande n'attend plus d'avance (annulée, expirée…) : signalé, jamais ignoré
        await tx.update(orders).set(flagReview(`paiement tardif : avance reçue alors que la commande est « ${order.status} »`)).where(eq(orders.id, order.id));
        await audit(tx, order.id, order.status, `Paiement d'avance tardif reçu (transaction #${t.id}) : décision requise (réactiver ou rembourser)`);
        return finish("late_payment", t.id);
      }
    }
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// 3. Expiration, annulation, réactivation
// ─────────────────────────────────────────────────────────────────────────────

async function restock(tx: Tx, orderId: number) {
  const items = await tx.select().from(orderItems).where(eq(orderItems.orderId, orderId));
  for (const it of items) {
    await tx.update(products).set({ stock: sql`${products.stock} + ${it.quantity}` }).where(eq(products.id, it.productId));
  }
}

/** Annule les commandes dont l'avance n'est pas arrivée à l'échéance et libère leur stock. À appeler par un planificateur. */
export async function expireUnpaidAdvances(now = new Date()): Promise<number[]> {
  const due = await db.select({ id: orders.id }).from(orders)
    .where(and(eq(orders.status, "AWAITING_ADVANCE"), sql`${orders.advanceDeadlineAt} < ${now.toISOString()}`));
  const done: number[] = [];
  for (const { id } of due) {
    await withTransaction(async (tx) => {
      const o = await lockOrder(tx, id);
      if (!o || o.status !== "AWAITING_ADVANCE") return;
      // un paiement « en cours de traitement » chez le prestataire n'est pas expiré
      const live = await tx.select().from(paymentTransactions).where(and(
        eq(paymentTransactions.orderId, id), eq(paymentTransactions.kind, "ADVANCE"), eq(paymentTransactions.status, "processing")));
      if (live.length > 0) return;
      await tx.update(paymentTransactions).set({ status: "cancelled", updatedAt: new Date() })
        .where(and(eq(paymentTransactions.orderId, id), eq(paymentTransactions.status, "pending")));
      await tx.update(orders).set({ status: "CANCELLED", updatedAt: new Date() }).where(eq(orders.id, id));
      await restock(tx, id);
      await audit(tx, id, "CANCELLED", "Avance non reçue avant l'échéance : commande annulée, stock libéré", null, "AWAITING_ADVANCE");
      done.push(id);
    });
  }
  return done;
}

/** Montant net d'avance encaissé et vérifié (payé − remboursé), en millimes. */
export async function netAdvanceReceived(tx: Tx | typeof db, orderId: number): Promise<number> {
  const rows = await tx.select().from(paymentTransactions).where(and(
    eq(paymentTransactions.orderId, orderId), eq(paymentTransactions.kind, "ADVANCE"),
    inArray(paymentTransactions.status, ["paid", "partially_refunded", "refunded"])));
  return rows.reduce((s, r) => s + r.amountMillimes - r.refundedMillimes, 0);
}

/**
 * Annule une commande. Si une avance a été payée, AUCUNE décision automatique n'est prise : la commande est
 * signalée et un remboursement (total ou partiel) doit être demandé explicitement par un responsable.
 */
export async function cancelOrder(orderId: number, staff: { id: number | null; name: string }, reason: string) {
  return withTransaction(async (tx) => {
    const o = await lockOrder(tx, orderId);
    if (!o) throw new PaymentServiceError("Commande introuvable", "ORDER_NOT_FOUND");
    if (o.status === "CANCELLED") return { alreadyCancelled: true, advanceNeedsDecision: false };
    if (o.status === "DELIVERED" || o.status === "RETURNED") throw new PaymentServiceError("Commande déjà livrée : utiliser le retour", "ALREADY_DELIVERED");
    const net = await netAdvanceReceived(tx, orderId);
    await tx.update(paymentTransactions).set({ status: "cancelled", updatedAt: new Date() })
      .where(and(eq(paymentTransactions.orderId, orderId), inArray(paymentTransactions.status, ["pending", "processing"])));
    await tx.update(orders).set({
      status: "CANCELLED",
      ...(net > 0 ? flagReview("annulation avec avance payée : décision de remboursement (total, partiel ou aucun) requise") : {}),
      updatedAt: new Date(),
    }).where(eq(orders.id, orderId));
    await restock(tx, orderId);
    await audit(tx, orderId, "CANCELLED", `Annulation : ${reason}${net > 0 ? ` — avance ${toDecimalString(net)} TND à traiter` : ""}`, staff, o.status);
    return { alreadyCancelled: false, advanceNeedsDecision: net > 0 };
  });
}

/** Réactive une commande annulée dont l'avance est arrivée tardivement, si le stock le permet. */
export async function reactivateAfterLatePayment(orderId: number, staff: { id: number; name: string }) {
  return withTransaction(async (tx) => {
    const o = await lockOrder(tx, orderId);
    if (!o || o.status !== "CANCELLED") throw new PaymentServiceError("Seule une commande annulée peut être réactivée", "NOT_CANCELLED");
    const net = await netAdvanceReceived(tx, orderId);
    if (net <= 0) throw new PaymentServiceError("Aucune avance payée sur cette commande", "NO_ADVANCE");
    const items = await tx.select().from(orderItems).where(eq(orderItems.orderId, orderId));
    for (const it of items) {
      const [p] = await tx.select().from(products).where(eq(products.id, it.productId)).for("update");
      if (!p || p.stock < it.quantity) throw new PaymentServiceError(`Stock insuffisant pour « ${it.productName} »`, "INSUFFICIENT_STOCK");
    }
    for (const it of items) {
      await tx.update(products).set({ stock: sql`${products.stock} - ${it.quantity}` }).where(eq(products.id, it.productId));
    }
    await tx.update(orders).set({
      status: "CONFIRMED", paymentStatus: "PARTIAL_PAID",
      advanceAmount: toDecimalString(net), remainingAmount: toDecimalString(parseTnd(o.total) - net),
      needsPaymentReview: false, paymentReviewReason: null, updatedAt: new Date(),
    }).where(eq(orders.id, orderId));
    await audit(tx, orderId, "CONFIRMED", "Commande réactivée après paiement tardif (stock revérifié)", staff, "CANCELLED");
    return { netAdvanceMillimes: net };
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// 4. Remboursements
// ─────────────────────────────────────────────────────────────────────────────

/** Demande de remboursement (total ou partiel) d'une transaction payée. Idempotente par clé. */
export async function requestRefund(input: {
  transactionId: number; amountMillimes: number; reason: string; staff: { id: number; name: string }; idempotencyKey: string;
}) {
  if (!Number.isSafeInteger(input.amountMillimes) || input.amountMillimes <= 0) throw new PaymentServiceError("Montant de remboursement invalide", "INVALID_AMOUNT");
  return withTransaction(async (tx) => {
    const [existing] = await tx.select().from(refunds).where(eq(refunds.idempotencyKey, input.idempotencyKey));
    if (existing) return existing;
    const [t] = await tx.select().from(paymentTransactions).where(eq(paymentTransactions.id, input.transactionId)).for("update");
    if (!t) throw new PaymentServiceError("Transaction introuvable", "TX_NOT_FOUND");
    if (!["paid", "partially_refunded"].includes(t.status)) throw new PaymentServiceError("Seule une transaction payée peut être remboursée", "NOT_REFUNDABLE");
    const pending = await tx.select().from(refunds).where(and(eq(refunds.transactionId, t.id), eq(refunds.status, "pending")));
    const reserved = pending.reduce((s, r) => s + r.amountMillimes, 0);
    if (input.amountMillimes > t.amountMillimes - t.refundedMillimes - reserved) {
      throw new PaymentServiceError("Le remboursement dépasse le montant remboursable", "EXCEEDS_REFUNDABLE");
    }
    const [r] = await tx.insert(refunds).values({
      transactionId: t.id, orderId: t.orderId, amountMillimes: input.amountMillimes, reason: input.reason,
      status: "pending", idempotencyKey: input.idempotencyKey, requestedBy: input.staff.id,
    }).returning();
    await audit(tx, t.orderId, (await lockOrder(tx, t.orderId)).status, `Remboursement demandé : ${toDecimalString(input.amountMillimes)} TND (${input.reason})`, input.staff);
    return r;
  });
}

/**
 * Exécute un remboursement : par API si le prestataire le permet, sinon le remboursement reste « pending »
 * jusqu'à confirmation manuelle (markRefundDone). Met à jour transaction et commande.
 */
export async function processRefund(refundId: number, staff: { id: number; name: string }, opts: { manualConfirmation?: string } = {}) {
  const [r0] = await db.select().from(refunds).where(eq(refunds.id, refundId));
  if (!r0) throw new PaymentServiceError("Remboursement introuvable", "REFUND_NOT_FOUND");
  if (r0.status === "succeeded") return r0;
  const [t0] = await db.select().from(paymentTransactions).where(eq(paymentTransactions.id, r0.transactionId));
  const provider = getProvider(t0.providerCode);

  let providerRef = opts.manualConfirmation ?? null;
  if (!providerRef) {
    if (!provider?.refund || !t0.providerReference) {
      throw new PaymentServiceError("Remboursement manuel requis : confirmer avec une référence", "MANUAL_REQUIRED");
    }
    providerRef = (await provider.refund({ providerReference: t0.providerReference, amountMillimes: r0.amountMillimes, idempotencyKey: r0.idempotencyKey })).providerRefundReference;
  }

  return withTransaction(async (tx) => {
    const [r] = await tx.select().from(refunds).where(eq(refunds.id, refundId)).for("update");
    if (r.status === "succeeded") return r;
    const [t] = await tx.select().from(paymentTransactions).where(eq(paymentTransactions.id, r.transactionId)).for("update");
    const newRefunded = t.refundedMillimes + r.amountMillimes;
    if (newRefunded > t.amountMillimes) throw new PaymentServiceError("Le remboursement dépasse le montant payé", "EXCEEDS_REFUNDABLE");
    const status = newRefunded === t.amountMillimes ? "refunded" : "partially_refunded";
    await tx.update(paymentTransactions).set({ refundedMillimes: newRefunded, status, updatedAt: new Date() }).where(eq(paymentTransactions.id, t.id));
    const [done] = await tx.update(refunds).set({ status: "succeeded", providerRefundReference: providerRef, updatedAt: new Date() }).where(eq(refunds.id, r.id)).returning();

    const order = await lockOrder(tx, t.orderId);
    const net = await netAdvanceReceived(tx, t.orderId);
    await tx.update(orders).set({
      advanceAmount: toDecimalString(net),
      remainingAmount: toDecimalString(Math.max(0, parseTnd(order.total) - net)),
      paymentStatus: net === 0 ? "REFUNDED" : order.paymentStatus,
      needsPaymentReview: false, paymentReviewReason: null,
      updatedAt: new Date(),
    }).where(eq(orders.id, order.id));
    await audit(tx, order.id, order.status, `Remboursement exécuté : ${toDecimalString(r.amountMillimes)} TND (${status})`, staff);
    return done;
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// 5. Encaissement du solde à la livraison
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Le livreur encaisse EXACTEMENT le montant restant dû, calculé ici à partir des transactions vérifiées.
 * Aucun montant n'est accepté en entrée. Une seule fois par commande. Le statut de livraison n'est pas modifié.
 */
export async function collectBalance(orderId: number, collector: { id: number; name: string }) {
  return withTransaction(async (tx) => {
    const o = await lockOrder(tx, orderId);
    if (!o) throw new PaymentServiceError("Commande introuvable", "ORDER_NOT_FOUND");
    if (o.paymentModel !== "ADVANCE_20") throw new PaymentServiceError("Commande hors modèle avance", "NOT_ADVANCE_ORDER");
    if (o.status !== "SHIPPED") throw new PaymentServiceError("La commande n'est pas en cours de livraison", "NOT_SHIPPED");
    if (o.needsPaymentReview) throw new PaymentServiceError("Paiement à vérifier par un responsable avant tout encaissement", "PAYMENT_REVIEW");

    const advanceNet = await netAdvanceReceived(tx, orderId);
    const advanceTx = await tx.select().from(paymentTransactions).where(and(
      eq(paymentTransactions.orderId, orderId), eq(paymentTransactions.kind, "ADVANCE"), inArray(paymentTransactions.status, ["paid", "partially_refunded", "refunded"])));
    if (advanceTx.length === 0) throw new PaymentServiceError("Avance non vérifiée : encaissement impossible", "ADVANCE_NOT_VERIFIED");

    const due = parseTnd(o.total) - advanceNet;
    if (due <= 0) throw new PaymentServiceError("Rien à encaisser", "NOTHING_DUE");

    const [existing] = await tx.select().from(paymentTransactions).where(eq(paymentTransactions.idempotencyKey, `balance:${orderId}`));
    if (existing) throw new PaymentServiceError("Solde déjà encaissé", "ALREADY_COLLECTED");

    const [row] = await tx.insert(paymentTransactions).values({
      orderId, kind: "BALANCE", providerCode: "cash", status: "paid", amountMillimes: due, currency: "TND",
      idempotencyKey: `balance:${orderId}`, collectedBy: collector.id, paidAt: new Date(),
    }).returning();
    await tx.update(orders).set({
      paymentStatus: "FULLY_PAID", remainingAmount: "0.000", paidAt: new Date(), updatedAt: new Date(),
    }).where(eq(orders.id, orderId));
    await audit(tx, orderId, o.status, `Solde de ${toDecimalString(due)} TND encaissé à la livraison`, collector);
    return { collectedMillimes: due, transactionId: row.id };
  });
}

/** Montants affichés au back-office et au livreur, calculés depuis les transactions vérifiées. */
export async function getPaymentSummary(orderId: number) {
  const [o] = await db.select().from(orders).where(eq(orders.id, orderId));
  if (!o) return null;
  const txs = await db.select().from(paymentTransactions).where(eq(paymentTransactions.orderId, orderId));
  const advanceNet = await netAdvanceReceived(db, orderId);
  const balancePaid = txs.filter((t) => t.kind === "BALANCE" && t.status === "paid").reduce((s, t) => s + t.amountMillimes, 0);
  const total = parseTnd(o.total);
  return {
    model: o.paymentModel,
    totalMillimes: total,
    deliveryFeeMillimes: parseTnd(o.deliveryFee),
    advanceExpectedMillimes: parseTnd(o.advanceRequired),
    advanceReceivedMillimes: advanceNet,
    balanceCollectedMillimes: balancePaid,
    dueAtDeliveryMillimes: o.paymentModel === "ADVANCE_20" ? Math.max(0, total - advanceNet - balancePaid) : Math.max(0, parseTnd(o.remainingAmount)),
    needsReview: o.needsPaymentReview,
    reviewReason: o.paymentReviewReason,
    transactions: txs.map((t) => ({
      id: t.id, kind: t.kind, provider: t.providerCode, status: t.status, amountMillimes: t.amountMillimes,
      refundedMillimes: t.refundedMillimes, reference: t.providerReference, paidAt: t.paidAt,
    })),
  };
}
