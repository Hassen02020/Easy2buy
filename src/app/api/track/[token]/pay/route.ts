/**
 * POST /api/track/[token]/pay   { "provider": "flouci" }
 * Démarre ou relance le paiement de l'avance d'une commande « en attente d'avance »
 * (après un échec, ou pour changer de moyen de paiement). Authentifié par le jeton d'accès de la commande.
 * Idempotent : sans changement de prestataire, renvoie la tentative en cours. Refuse si l'avance est déjà payée.
 */
import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { orders } from "@/db/schema";
import { isPlausibleToken } from "@/lib/order-access";
import { clientIp, consume } from "@/lib/throttle";
import { PaymentServiceError, startAdvancePayment } from "@/lib/payments/service";

export async function POST(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!(await consume(`pay:ip:${clientIp(req.headers)}`, 15 * 60 * 1000, 30))) {
    return NextResponse.json({ error: "Trop de tentatives" }, { status: 429, headers: { "Retry-After": "900" } });
  }
  if (!isPlausibleToken(token)) return NextResponse.json({ error: "Lien invalide" }, { status: 404 });

  const body = await req.json().catch(() => null);
  const provider = body && typeof body === "object" && typeof (body as { provider?: unknown }).provider === "string"
    ? (body as { provider: string }).provider : "";
  if (!provider) return NextResponse.json({ error: "Moyen de paiement requis" }, { status: 400 });

  const [order] = await db.select({ id: orders.id }).from(orders).where(eq(orders.accessToken, token));
  if (!order) return NextResponse.json({ error: "Lien invalide" }, { status: 404 });

  try {
    const t = await startAdvancePayment(order.id, provider);
    return NextResponse.json({
      transactionId: t.id,
      status: t.status,
      providerReference: t.providerReference,
      redirectUrl: "redirectUrl" in t ? t.redirectUrl : undefined,
    });
  } catch (e) {
    if (e instanceof PaymentServiceError) {
      const status = e.code === "ALREADY_PAID" ? 409 : e.code === "PROVIDER_UNAVAILABLE" ? 422 : 409;
      return NextResponse.json({ error: e.message, code: e.code }, { status });
    }
    console.error("[POST /api/track/[token]/pay]", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}
