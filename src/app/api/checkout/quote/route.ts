/**
 * POST /api/checkout/quote   { items: [{ productId, quantity }], city }
 * Devis calculé par le serveur : sous-total, remises, livraison, total, avance de 20 %, solde à la livraison.
 * Aucun montant n'est lu dans la requête. Lecture seule : ne réserve pas de stock et ne crée rien.
 */
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { buildQuote } from "@/lib/payments/quote";
import { clientIp, consume } from "@/lib/throttle";

const schema = z.object({
  items: z.array(z.object({ productId: z.number().int().positive(), quantity: z.number().int().min(1).max(100) })).min(1).max(50),
  city: z.string().max(100).default(""),
});

export async function POST(req: NextRequest) {
  if (!(await consume(`quote:ip:${clientIp(req.headers)}`, 5 * 60 * 1000, 60))) {
    return NextResponse.json({ error: "Trop de requêtes" }, { status: 429, headers: { "Retry-After": "300" } });
  }
  const body = await req.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Requête invalide" }, { status: 422 });

  const result = await buildQuote(parsed.data);
  if (!result.ok) {
    return NextResponse.json({ error: result.error, code: result.code, unavailable: result.unavailable }, { status: result.code === "UNAVAILABLE" ? 409 : 422 });
  }
  return NextResponse.json(result.quote);
}
