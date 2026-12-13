/**
 * page-permissions.ts — source unique des rôles autorisés par page d'administration.
 * Compatible Edge (aucun import runtime) : utilisé par le middleware ET par le layout /admin.
 */
import type { StaffRole } from "@/db/schema";

export const ADMIN_PAGE_PERMISSIONS: Record<string, StaffRole[]> = {
  "/admin/dashboard":  ["ADMIN"],
  "/admin/orders":     ["ADMIN", "AGENT"],
  "/admin/products":   ["ADMIN"],
  "/admin/customers":  ["ADMIN", "AGENT"],
  "/admin/analytics":  ["ADMIN"],
  "/admin/mon-espace": ["ADMIN", "AGENT", "LIVREUR"],
  "/admin/tournee":    ["ADMIN", "LIVREUR"],
  "/admin/tournees":   ["ADMIN", "AGENT"],
  "/admin/staff":      ["ADMIN"],
};

/** Rôles autorisés pour un chemin : le préfixe le PLUS LONG gagne (« /admin/tournees » avant « /admin/tournee »). */
export function allowedRolesFor(pathname: string): StaffRole[] | null {
  const match = Object.keys(ADMIN_PAGE_PERMISSIONS)
    .filter((p) => pathname === p || pathname.startsWith(p + "/"))
    .sort((a, b) => b.length - a.length)[0];
  return match ? ADMIN_PAGE_PERMISSIONS[match] : null;
}

export function defaultAdminRedirect(role: StaffRole): string {
  switch (role) {
    case "ADMIN":   return "/admin/dashboard";
    case "AGENT":   return "/admin/orders";
    case "LIVREUR": return "/admin/tournee";
  }
}

export const ADMIN_PATH_HEADER = "x-e2b-path";
