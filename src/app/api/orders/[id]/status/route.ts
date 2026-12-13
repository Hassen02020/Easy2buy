/**
 * PATCH /api/orders/[id]/status
 * --------------------------------
 * Met à jour le statut d'une commande via la machine d'état.
 * Accès : session staff obligatoire.
 *  - ADMIN et AGENT : toute transition autorisée par la machine d'état.
 *  - LIVREUR : uniquement DELIVERED ou RETURNED, et seulement sur une commande qui lui est assignée.
 */

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { orders } from "@/db/schema";
import { getSession } from "@/lib/session";
import { updateOrderStatus, InvalidTransitionError, OrderNotFoundError } from "@/lib/order-status";

const patchSchema = z.object({
  status: z.enum(["PENDING", "CONFIRMED", "PREPARING", "SHIPPED", "DELIVERED", "CANCELLED", "RETURNED"]),
  courierRemarks: z.string().max(500).optional(),
});

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  }

  const { id } = await params;
  const orderId = parseInt(id, 10);

  if (isNaN(orderId) || orderId <= 0) {
    return NextResponse.json({ error: "ID invalide" }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Corps invalide" }, { status: 400 });
  }

  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Statut invalide", details: parsed.error.flatten() },
      { status: 422 }
    );
  }

  const { status, courierRemarks } = parsed.data;

  // Autorisation par rôle
  if (session.role === "LIVREUR") {
    if (status !== "DELIVERED" && status !== "RETURNED") {
      return NextResponse.json({ error: "Accès refusé" }, { status: 403 });
    }
    const [own] = await db
      .select({ deliveredBy: orders.deliveredBy })
      .from(orders)
      .where(eq(orders.id, orderId));
    if (!own || own.deliveredBy !== session.id) {
      // Même réponse qu'une commande inexistante : pas d'information sur les commandes des autres
      return NextResponse.json({ error: "Commande introuvable" }, { status: 404 });
    }
  } else if (session.role !== "ADMIN" && session.role !== "AGENT") {
    return NextResponse.json({ error: "Accès refusé" }, { status: 403 });
  }

  try {
    // La transition est validée par la machine d'état AVANT toute écriture
    const updated = await updateOrderStatus(orderId, status, {
      staffId: session.id,
      staffName: session.name,
      note: courierRemarks,
    });
    // Remarques livreur : persistées seulement si la transition a réussi
    if (courierRemarks) {
      await db.update(orders).set({ courierRemarks }).where(eq(orders.id, orderId));
    }
    return NextResponse.json({ success: true, order: updated });
  } catch (err) {
    if (err instanceof OrderNotFoundError) {
      return NextResponse.json({ error: err.message }, { status: 404 });
    }
    if (err instanceof InvalidTransitionError) {
      return NextResponse.json({ error: err.message }, { status: 409 });
    }
    console.error("[PATCH /api/orders/status]", err);
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}
