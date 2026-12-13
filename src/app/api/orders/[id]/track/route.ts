/**
 * GET /api/orders/[id]/track?p=1234
 * Repli « numéro de commande + 4 derniers chiffres du téléphone ».
 * Réponse limitée : nom masqué, jamais de facture. Pour le suivi complet, utiliser le lien à jeton
 * (/api/track/[token]) remis à la commande.
 *
 * Limitations d'essais, comptées AVANT la vérification (atomique : une rafale parallèle ne passe pas) :
 *  - par commande (5 / 15 min) : bloque une attaque répartie sur plusieurs adresses IP ;
 *  - par adresse IP (10 / 15 min).
 * Le blocage d'une commande n'empêche pas son propriétaire d'utiliser son lien à jeton.
 */
import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { orders } from "@/db/schema";
import { phoneLast4Matches } from "@/lib/order-access";
import { buildTrackPayload } from "@/lib/track";
import { clientIp, consume } from "@/lib/throttle";

const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILS_PER_IP = 10;
const MAX_FAILS_PER_ORDER = 5;
const NOT_FOUND = { error: "Aucune commande trouvée avec ces informations." };
const TOO_MANY = { error: "Trop de tentatives. Utilisez le lien de suivi reçu à la commande ou réessayez plus tard." };

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const orderId = parseInt(id, 10);
  if (isNaN(orderId) || orderId <= 0) {
    return NextResponse.json({ error: "Numéro invalide" }, { status: 400 });
  }

  const p = req.nextUrl.searchParams.get("p");
  const ipKey = `track:ip:${clientIp(req.headers)}`;
  const orderKey = `track:order:${orderId}`;

  const [ipOk, orderOk] = await Promise.all([
    consume(ipKey, WINDOW_MS, MAX_FAILS_PER_IP),
    consume(orderKey, WINDOW_MS, MAX_FAILS_PER_ORDER),
  ]);
  if (!ipOk || !orderOk) {
    return NextResponse.json(TOO_MANY, { status: 429, headers: { "Retry-After": "900" } });
  }

  const [order] = await db.select().from(orders).where(eq(orders.id, orderId));

  // Même réponse pour « commande inexistante » et « téléphone incorrect » : pas d'énumération.
  if (!order || !phoneLast4Matches(order.customerPhone, p)) {
    return NextResponse.json(NOT_FOUND, { status: 404 });
  }
  // Pas de remise à zéro après un succès : un attaquant l'exploiterait pour effacer ses essais.

  return NextResponse.json(await buildTrackPayload(order, false));
}
