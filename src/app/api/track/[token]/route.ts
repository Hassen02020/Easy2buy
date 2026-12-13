/**
 * GET /api/track/[token]
 * Suivi complet par jeton d'accès aléatoire (192 bits) remis au client à la commande.
 * Les requêtes sont limitées par adresse IP (30 / 15 min, comptées avant vérification) ; un jeton valide n'est jamais bloqué
 * par les échecs d'autres personnes sur la même commande.
 */
import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { orders } from "@/db/schema";
import { isPlausibleToken, tokenMatches } from "@/lib/order-access";
import { buildTrackPayload } from "@/lib/track";
import { clientIp, consume } from "@/lib/throttle";

const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILS_PER_IP = 30;
const NOT_FOUND = { error: "Lien de suivi invalide." };

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  const { token } = await params;
  const ipKey = `track:token:ip:${clientIp(req.headers)}`;

  if (!(await consume(ipKey, WINDOW_MS, MAX_FAILS_PER_IP))) {
    return NextResponse.json(
      { error: "Trop de tentatives. Réessayez plus tard." },
      { status: 429, headers: { "Retry-After": "900" } }
    );
  }

  if (!isPlausibleToken(token)) {
    return NextResponse.json(NOT_FOUND, { status: 404 });
  }

  const [order] = await db.select().from(orders).where(eq(orders.accessToken, token));
  if (!order || !tokenMatches(order.accessToken, token)) {
    return NextResponse.json(NOT_FOUND, { status: 404 });
  }

  return NextResponse.json({ ...(await buildTrackPayload(order, true)), accessToken: token });
}
