/**
 * lib/session.ts
 * ---------------
 * Gestion de session staff côté serveur.
 * En production : remplacer par JWT / NextAuth / Lucia.
 * Pour l'instant : cookie `staffId` signé (simple, extensible).
 *
 * Usage dans une page :
 *   const session = await getSession();
 *   if (!session) redirect("/admin/login");
 */

import { cookies } from "next/headers";
import { db } from "@/db";
import { staff } from "@/db/schema";
import { eq } from "drizzle-orm";
import type { StaffRole } from "@/db/schema";
import { SESSION_COOKIE, verifySession } from "@/lib/auth-token";
import { passwordVersion } from "@/lib/password";

export interface StaffSession {
  id: number;
  name: string;
  email: string;
  role: StaffRole;
}

/**
 * Vérifie le jeton signé du cookie de session, puis recharge le membre depuis la DB
 * (compte actif, rôle courant). Retourne null si absent, falsifié, expiré ou désactivé.
 */
export async function getSession(): Promise<StaffSession | null> {
  const cookieStore = await cookies();
  const payload = await verifySession(cookieStore.get(SESSION_COOKIE)?.value);
  if (!payload) return null;

  const [member] = await db
    .select({ id: staff.id, name: staff.name, email: staff.email, role: staff.role, active: staff.active, passwordHash: staff.passwordHash })
    .from(staff)
    .where(eq(staff.id, payload.sid));

  if (!member || !member.active || !member.role) return null;
  // Mot de passe changé depuis l'émission du jeton : session invalide
  if (passwordVersion(member.passwordHash) !== payload.pv) return null;
  return { id: member.id, name: member.name, email: member.email, role: member.role };
}

/** À appeler en tête de chaque action serveur : lance une erreur si non connecté ou rôle insuffisant. */
export async function requireStaff(allowed?: StaffRole[]): Promise<StaffSession> {
  const session = await getSession();
  if (!session) throw new Error("Non authentifié");
  if (allowed && !allowed.includes(session.role)) throw new Error("Accès refusé");
  return session;
}

/**
 * Retourne l'URL de redirection par défaut selon le rôle.
 */
export function defaultRedirect(role: StaffRole): string {
  switch (role) {
    case "ADMIN":   return "/admin/dashboard";
    case "AGENT":   return "/admin/orders";
    case "LIVREUR": return "/admin/tournee";
    default:        return "/admin/tournee";
  }
}

/**
 * Pages autorisées par rôle (utilisé par le middleware).
 */
export const PAGE_PERMISSIONS: Record<string, StaffRole[]> = {
  "/admin/dashboard":  ["ADMIN"],
  "/admin/orders":     ["ADMIN", "AGENT"],
  "/admin/products":   ["ADMIN"],
  "/admin/customers":  ["ADMIN", "AGENT"],
  "/admin/analytics":  ["ADMIN"],
  "/admin/mon-espace": ["ADMIN", "AGENT", "LIVREUR"],
  "/admin/tournee":    ["ADMIN", "LIVREUR"],
  "/admin/login":      ["ADMIN", "AGENT", "LIVREUR"],
};
