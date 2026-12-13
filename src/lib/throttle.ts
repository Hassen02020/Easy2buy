/**
 * throttle.ts — limitation des tentatives échouées, partagée entre instances serverless
 * via la table `auth_attempts`. Si la table est indisponible (migration non appliquée),
 * on bascule sur un compteur mémoire de l'instance et on le journalise : la protection
 * est alors plus faible, jamais absente.
 */
import { and, count, eq, gt, lt } from "drizzle-orm";
import { db } from "@/db";
import { authAttempts } from "@/db/schema";

const memory = new Map<string, number[]>();

function memCount(key: string, windowMs: number): number {
  const now = Date.now();
  const kept = (memory.get(key) ?? []).filter((t) => now - t < windowMs);
  memory.set(key, kept);
  return kept.length;
}

/** Nombre d'échecs récents pour une clé. */
export async function recentFailures(key: string, windowMs: number): Promise<number> {
  try {
    const since = new Date(Date.now() - windowMs);
    const [row] = await db
      .select({ n: count() })
      .from(authAttempts)
      .where(and(eq(authAttempts.key, key), gt(authAttempts.createdAt, since)));
    return Math.max(Number(row?.n ?? 0), memCount(key, windowMs));
  } catch (e) {
    console.error("[throttle] table auth_attempts indisponible, repli mémoire :", e instanceof Error ? e.message : e);
    return memCount(key, windowMs);
  }
}

/** Enregistre un échec. */
export async function recordFailure(key: string, windowMs: number): Promise<void> {
  const now = Date.now();
  memory.set(key, [...(memory.get(key) ?? []).filter((t) => now - t < windowMs), now]);
  try {
    await db.insert(authAttempts).values({ key });
    // Nettoyage opportuniste des lignes anciennes (1 % des écritures)
    if (Math.random() < 0.01) {
      await db.delete(authAttempts).where(lt(authAttempts.createdAt, new Date(now - 24 * 60 * 60 * 1000)));
    }
  } catch {
    /* repli mémoire déjà enregistré */
  }
}

/** Efface les échecs d'une clé (après succès). */
export async function clearFailures(key: string): Promise<void> {
  memory.delete(key);
  try {
    await db.delete(authAttempts).where(eq(authAttempts.key, key));
  } catch {
    /* ignoré */
  }
}

/** Adresse IP du client derrière Vercel (premier élément de x-forwarded-for). */
export function clientIp(headers: Headers): string {
  return headers.get("x-forwarded-for")?.split(",")[0]?.trim() || headers.get("x-real-ip") || "inconnue";
}
