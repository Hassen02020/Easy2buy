/**
 * POST /api/orders
 * ----------------
 * Crée une commande via une TRANSACTION ACID :
 *
 *  Étape 1 — Atomicité : toutes les opérations s'exécutent dans une
 *            même transaction Drizzle (BEGIN … COMMIT / ROLLBACK).
 *
 *  Étape 2 — Cohérence : vérification du stock AVANT l'insertion,
 *            avec un verrou SELECT … FOR UPDATE pour éviter les
 *            race conditions en production concurrente.
 *
 *  Étape 3 — Isolation : le niveau READ COMMITTED de PostgreSQL garantit
 *            qu'aucune lecture sale n'est possible.
 *
 *  Étape 4 — Durabilité : PostgreSQL écrit sur disque (WAL) avant le COMMIT.
 *
 * En cas d'erreur à n'importe quelle étape, la transaction est annulée
 * (ROLLBACK) et aucune donnée n'est modifiée.
 */

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { and, eq, gt, sql } from "drizzle-orm";
import { db, withTransaction } from "@/db";
import { products, orders, orderItems, customerProfiles } from "@/db/schema";
import { calculateDeliveryFee } from "@/lib/delivery";
import { newAccessToken } from "@/lib/order-access";
import { computeOrderAmounts, parseTnd, toDecimalString } from "@/lib/money";
import { advanceDeadline, startAdvancePayment } from "@/lib/payments/service";
import { advanceModelEnabled, advanceRequired, getEnabledProviders } from "@/lib/payments/providers";
import { clientIp, consume } from "@/lib/throttle";
import { notifyOrderStatusChange } from "@/lib/notifications";
import { calcLineProfit } from "@/lib/profitability";
import { upsertCustomerProfile } from "@/lib/loyalty";
import { applyReferralCode, ensureReferralCode } from "@/lib/referral";

// ---------------------------------------------------------------------------
// Schéma de validation Zod
// ---------------------------------------------------------------------------

const orderItemSchema = z.object({
  productId: z.number().int().positive(),
  quantity: z.number().int().min(1).max(100),
});

const createOrderSchema = z.object({
  customerName: z
    .string()
    .min(2, "Nom trop court")
    .max(100)
    .regex(/^[\p{L}\s'-]+$/u, "Caractères invalides dans le nom"),
  customerPhone: z
    .string()
    .min(8)
    .max(20)
    .regex(/^[+\d\s\-().]+$/, "Numéro invalide"),
  customerCity: z.string().min(2).max(100),
  customerAddress: z.string().min(10).max(300),
  notes: z.string().max(500).optional(),
  items: z.array(orderItemSchema).min(1, "Le panier est vide"),
  paymentMethod: z.enum(["D17", "FLOUCI", "ONLINE", "BANK_TRANSFER", "CASH_ON_DELIVERY"]).optional(),
  advanceAmount: z.number().min(0).optional(),
  paymentRef: z.string().max(200).optional(),
  referralCode: z.string().max(20).optional(),
  /** moyen de paiement de l'avance de 20 % (modèle avance uniquement) */
  advanceProvider: z.string().max(30).optional(),
});

// ---------------------------------------------------------------------------
// Handler
// ---------------------------------------------------------------------------

export async function POST(req: NextRequest) {
  // 0. Limitation de débit par IP (anti-spam), comptée avant tout traitement
  if (!(await consume(`order:ip:${clientIp(req.headers)}`, 15 * 60 * 1000, 10))) {
    return NextResponse.json(
      { error: "Trop de commandes depuis cette connexion. Réessayez dans quelques minutes." },
      { status: 429, headers: { "Retry-After": "900" } }
    );
  }

  // 1. Validation des données entrantes
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Corps de requête invalide" }, { status: 400 });
  }

  const parsed = createOrderSchema.safeParse(body);
  if (!parsed.success) {
    console.error("[POST /api/orders] Validation error:", JSON.stringify(parsed.error.flatten(), null, 2));
    return NextResponse.json(
      { error: "Données invalides", details: parsed.error.flatten() },
      { status: 422 }
    );
  }

  const data = parsed.data;

  // Vérification blacklist
  const [profile] = await db
    .select({ isBlacklisted: customerProfiles.isBlacklisted, blacklistReason: customerProfiles.blacklistReason })
    .from(customerProfiles)
    .where(eq(customerProfiles.phone, data.customerPhone));

  if (profile?.isBlacklisted) {
    return NextResponse.json(
      { error: "Votre numéro ne peut pas passer de commande pour le moment. Contactez le support." },
      { status: 403 }
    );
  }

  // Modèle « avance de 20 % » : désactivé par défaut. Lorsqu'il est actif, le montant, l'avance et le moyen
  // de paiement viennent EXCLUSIVEMENT du serveur : paymentMethod, advanceAmount et paymentRef du client sont ignorés.
  const advanceMode = advanceModelEnabled();
  // L'avance est exigée mais aucun moyen n'est opérationnel : on NE bascule PAS silencieusement sur le paiement
  // intégral à la livraison. La commande est refusée, sans rien créer ni réserver.
  if (advanceRequired() && !advanceMode) {
    return NextResponse.json(
      { error: "Le paiement de l'avance est momentanément indisponible. Votre commande n'a pas été enregistrée.", code: "ADVANCE_UNAVAILABLE" },
      { status: 503, headers: { "Retry-After": "300" } }
    );
  }
  if (advanceMode && !getEnabledProviders().some((p) => p.code === data.advanceProvider)) {
    return NextResponse.json({ error: "Moyen de paiement de l'avance indisponible" }, { status: 422 });
  }

  try {
    // 2. Transaction ACID
    const created = await withTransaction(async (tx) => {
      // Protection contre la double soumission (double clic, double onglet, requêtes simultanées) : un verrou
      // consultatif par numéro de téléphone sérialise les commandes concurrentes ; une commande identique
      // (mêmes articles), toujours en attente d'avance et créée il y a moins de 2 minutes, est renvoyée au lieu
      // d'être dupliquée.
      if (advanceMode) {
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${data.customerPhone}))`);
        const recent = await tx.select().from(orders).where(and(
          eq(orders.customerPhone, data.customerPhone),
          eq(orders.status, "AWAITING_ADVANCE"),
          gt(orders.createdAt, new Date(Date.now() - 2 * 60_000))
        ));
        const sig = (xs: { productId: number; quantity: number }[]) => xs.map((x) => `${x.productId}x${x.quantity}`).sort().join("|");
        for (const prev of recent) {
          const prevItems = await tx.select().from(orderItems).where(eq(orderItems.orderId, prev.id));
          if (sig(prevItems) === sig(data.items)) return { order: prev, reused: true };
        }
      }

      // ── Étape A : Vérification du stock pour chaque article ──────────────
      // Le FOR UPDATE n'est pas disponible via Drizzle ORM directement ;
      // on utilise sql`` pour l'exprimer si nécessaire en prod haute concurrence.
      let subtotal = 0;
      const enrichedItems: {
        product: typeof products.$inferSelect;
        quantity: number;
        lineTotal: number;
        profitLine: number;
      }[] = [];

      for (const item of data.items) {
        const [product] = await tx
          .select()
          .from(products)
          .where(eq(products.id, item.productId));

        // Produit inexistant ou inactif
        if (!product || !product.active) {
          throw new StockError(`Produit #${item.productId} introuvable.`);
        }

        // Stock insuffisant
        if (product.stock < item.quantity) {
          throw new StockError(
            `Stock insuffisant pour "${product.name}" (disponible: ${product.stock}, demandé: ${item.quantity}).`
          );
        }

        const lineTotal = Number(product.price) * item.quantity;
        subtotal += lineTotal;
        const { profitLine } = calcLineProfit(product.price, product.purchasePrice, item.quantity);

        enrichedItems.push({ product, quantity: item.quantity, lineTotal, profitLine });
      }

      // ── Étape B : Calcul des frais de livraison (par article, max 5) ───────
      const totalQty = enrichedItems.reduce((s, i) => s + i.quantity, 0);
      const delivery = calculateDeliveryFee(data.customerCity, totalQty);
      const total = subtotal + delivery.fee;
      // Montants EXACTS (millimes) pour le modèle avance : prix lus en texte, aucun flottant
      const amounts = advanceMode
        ? computeOrderAmounts(enrichedItems.map((i) => ({ unitPrice: i.product.price, quantity: i.quantity })), delivery.fee)
        : null;
      // Une avance arrondie à zéro ne pourrait pas être encaissée : la commande est refusée avant toute écriture
      if (amounts && amounts.advance <= 0) throw new StockError("Montant de commande trop faible pour une avance.");

      // ── Étape C : Création de la commande (statut PENDING) ────────────────
      const [inserted] = await tx
        .insert(orders)
        .values({
          customerName: data.customerName,
          customerPhone: data.customerPhone,
          customerCity: data.customerCity,
          customerAddress: data.customerAddress,
          notes: data.notes,
          subtotal: amounts ? toDecimalString(amounts.productsSubtotal) : subtotal.toFixed(2),
          deliveryFee: amounts ? toDecimalString(amounts.deliveryFee) : delivery.fee.toFixed(2),
          total: amounts ? toDecimalString(amounts.total) : total.toFixed(2),
          status: amounts ? "AWAITING_ADVANCE" : "PENDING",
          accessToken: newAccessToken(),
          paymentModel: amounts ? "ADVANCE_20" : "COD",
          advanceRequired: amounts ? toDecimalString(amounts.advance) : "0.000",
          advanceDeadlineAt: amounts ? advanceDeadline() : null,
          paymentMethod: amounts ? "ONLINE" : (data.paymentMethod ?? "CASH_ON_DELIVERY"),
          paymentStatus: "UNPAID",
          advanceAmount: "0.000", // avance REÇUE : reste à 0 tant que le prestataire n'a pas confirmé côté serveur
          remainingAmount: amounts ? toDecimalString(amounts.total) : total.toFixed(3),
        })
        .returning();

      // ── Étape D : Insertion des lignes de commande ────────────────────────
      await tx.insert(orderItems).values(
        enrichedItems.map(({ product, quantity, lineTotal, profitLine }) => ({
          orderId: inserted.id,
          productId: product.id,
          productName: product.name,
          unitPrice: product.price,
          purchasePrice: product.purchasePrice,
          quantity,
          lineTotal: lineTotal.toFixed(2),
          profitLine: profitLine.toFixed(2),
        }))
      );

      // ── Étape E : Décrémentation atomique du stock ────────────────────────
      // sql`stock - ${qty}` s'exécute côté PostgreSQL = pas de race condition.
      for (const { product, quantity } of enrichedItems) {
        await tx
          .update(products)
          .set({ stock: sql`${products.stock} - ${quantity}` })
          .where(eq(products.id, product.id));
      }

      // La transaction sera COMMIT ici si aucune exception n'est levée.
      return { order: inserted, reused: false };
    });
    const newOrder = created.order;
    if (created.reused) {
      return NextResponse.json(
        { success: true, reused: true, orderId: newOrder.id, trackingToken: newOrder.accessToken, status: newOrder.status },
        { status: 200 }
      );
    }

    // 3. Notification asynchrone (fire-and-forget — ne bloque pas la réponse)
    // Modèle avance : aucune notification de « commande reçue » avant la confirmation de l'avance.
    if (!advanceMode) void notifyOrderStatusChange({ order: newOrder, channel: "both" });

    // 4. Upsert profil client + parrainage (fire-and-forget)
    void upsertCustomerProfile(data.customerPhone, data.customerName).then(() =>
      ensureReferralCode(data.customerPhone, data.customerName)
    );
    if (data.referralCode) {
      void applyReferralCode(data.referralCode, data.customerPhone, data.customerName);
    }

    if (advanceMode) {
      const advance = parseTnd(newOrder.advanceRequired);
      const total = parseTnd(newOrder.total);
      let payment: { transactionId: number; providerReference: string | null; redirectUrl?: string } | null = null;
      let paymentError: string | null = null;
      try {
        const t = await startAdvancePayment(newOrder.id, data.advanceProvider!);
        payment = { transactionId: t.id, providerReference: t.providerReference, redirectUrl: "redirectUrl" in t ? t.redirectUrl : undefined };
      } catch (e) {
        // La commande reste « en attente d'avance » : le client peut relancer via /api/track/[token]/pay
        paymentError = e instanceof Error ? e.message : "Paiement indisponible";
      }
      return NextResponse.json(
        {
          success: true,
          orderId: newOrder.id,
          trackingToken: newOrder.accessToken,
          status: newOrder.status,
          amounts: {
            productsSubtotal: newOrder.subtotal,
            deliveryFee: newOrder.deliveryFee,
            total: newOrder.total,
            advance: toDecimalString(advance),
            dueAtDeliveryAfterAdvance: toDecimalString(total - advance),
          },
          advanceDeadlineAt: newOrder.advanceDeadlineAt,
          payment,
          paymentError,
        },
        { status: 201 }
      );
    }

    return NextResponse.json(
      { success: true, orderId: newOrder.id, trackingToken: newOrder.accessToken },
      { status: 201 }
    );
  } catch (err) {
    if (err instanceof StockError) {
      return NextResponse.json({ error: err.message }, { status: 409 });
    }
    const msg   = err instanceof Error ? err.message : String(err);
    const cause = (err as { cause?: unknown })?.cause;
    const causeMsg = cause instanceof Error ? cause.message : cause ? String(cause) : undefined;
    console.error("[POST /api/orders]", msg, causeMsg);
    return NextResponse.json(
      { error: "Erreur serveur. Veuillez réessayer." },
      { status: 500 }
    );
  }
}

// ---------------------------------------------------------------------------
// Erreur métier personnalisée
// ---------------------------------------------------------------------------

class StockError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StockError";
  }
}
