/**
 * POST /api/payments/webhook/[provider]
 * Notification SERVEUR d'un prestataire de paiement. Seule source de confirmation d'une avance :
 * jamais une redirection du navigateur ni une déclaration du client.
 *  - corps brut lu tel quel (la signature porte sur les octets reçus) ;
 *  - signature vérifiée par l'adaptateur du prestataire ; sinon 401, journalisée, sans effet ;
 *  - idempotent : une notification déjà reçue répond 200 sans rien modifier ;
 *  - un prestataire non intégré/non activé répond 404.
 */
import { NextRequest, NextResponse } from "next/server";
import { applyProviderNotification } from "@/lib/payments/service";

export const runtime = "nodejs";
const MAX_BODY_BYTES = 64 * 1024;

export async function POST(req: NextRequest, { params }: { params: Promise<{ provider: string }> }) {
  const { provider } = await params;
  const raw = await req.text();
  if (Buffer.byteLength(raw) > MAX_BODY_BYTES) {
    return NextResponse.json({ error: "Corps trop volumineux" }, { status: 413 });
  }
  const result = await applyProviderNotification(provider, raw, req.headers);
  return NextResponse.json({ outcome: result.outcome }, { status: result.httpStatus });
}
