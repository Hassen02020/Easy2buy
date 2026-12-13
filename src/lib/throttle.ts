/**
 * throttle.ts — limitation des tentatives, partagée entre instances serverless via la table
 * `auth_attempts`.
 *
 * `consume` est ATOMIQUE au sens utile : on insère la tentative d'abord, puis on compte. Une rafale de
 * requêtes parallèles ne peut donc pas passer toutes sous le plafond avant qu'aucune ne soit enregistrée.
 * Si la table est indisponible (migration non appliquée), on bascule sur un compteur mémoire de
 * l'instance et on le journalise : la protection est alors plus faible, jamais absente.
 */
import { and, count, eq, gt, lt } from "drizzle-orm";
import { db } from "@/db";
import { authAttempts } from "@/db/schema";

const memory = new Map<string, number[]>();

function memConsume(key: string, windowMs: number): number {
  const now = Date.now();
  const kept = (memory.get(key) ?? []).filter((t) => now - t < windowMs);
  kept.push(now);
  memory.set(key, kept);
  return kept.length;
}

/**
 * Enregistre une tentative pour `key` puis indique si elle est autorisée.
 * @returns true si le nombre de tentatives dans la fenêtre reste ≤ max
 */
export async function consume(key: string, windowMs: number, max: number): Promise<boolean> {
  const inMemory = memConsume(key, windowMs);
  try {
    await db.insert(authAttempts).values({ key });
    const since = new Date(Date.now() - windowMs);
    const [row] = await db
      .select({ n: count() })
      .from(authAttempts)
      .where(and(eq(authAttempts.key, key), gt(authAttempts.createdAt, since)));
    // Nettoyage opportuniste des lignes anciennes (1 % des écritures)
    if (Math.random() < 0.01) {
      await db.delete(authAttempts).where(lt(authAttempts.createdAt, new Date(Date.now() - 24 * 60 * 60 * 1000)));
    }
    return Number(row?.n ?? 0) <= max;
  } catch (e) {
    console.error("[throttle] table auth_attempts indisponible, repli mémoire :", e instanceof Error ? e.message : e);
    return inMemory <= max;
  }
}

/** Efface les tentatives d'une clé (après une authentification réussie, pour les clés propres à ce compte). */
export async function clearKey(key: string): Promise<void> {
  memory.delete(key);
  try {
    await db.delete(authAttempts).where(eq(authAttempts.key, key));
  } catch {
    /* ignoré */
  }
}

/**
 * Adresse IP du client. Sur Vercel, `x-vercel-forwarded-for` est posé par la plateforme.
 * Hors Vercel, `x-forwarded-for` est falsifiable par le client : à restreindre au proxy de confiance.
 */
export function clientIp(headers: Headers): string {
  return (
    headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim() ||
    headers.get("x-real-ip")?.trim() ||
    headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "inconnue"
  );
}
