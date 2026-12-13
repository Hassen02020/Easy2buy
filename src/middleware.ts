/**
 * middleware.ts — RBAC strict sur /admin/*
 * -----------------------------------------
 * Chaque requête vers /admin/* est interceptée.
 * Si pas de session signée valide → redirect /admin/login
 * Si rôle insuffisant → redirect vers la page par défaut du rôle
 *
 * Note: le middleware ne peut pas appeler la DB (Edge runtime).
 * Le rôle est lu dans le jeton signé ; les pages et actions revérifient en base.
 */

import { NextRequest, NextResponse } from "next/server";
import type { StaffRole } from "@/db/schema";
import { SESSION_COOKIE, verifySession } from "@/lib/auth-token";

const PAGE_PERMISSIONS: Record<string, StaffRole[]> = {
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

function defaultRedirect(role: StaffRole): string {
  switch (role) {
    case "ADMIN":   return "/admin/dashboard";
    case "AGENT":   return "/admin/orders";
    case "LIVREUR": return "/admin/tournee";
  }
}

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  // Laisser passer login et API
  if (pathname === "/admin/login" || pathname.startsWith("/api/")) {
    return NextResponse.next();
  }

  if (!pathname.startsWith("/admin")) return NextResponse.next();

  // Le rôle vient du jeton signé (HMAC) : un cookie modifié par le client est rejeté.
  const payload = await verifySession(req.cookies.get(SESSION_COOKIE)?.value);
  const staffRole = payload?.role;

  // Pas connecté ou jeton invalide → login
  if (!payload || !staffRole) {
    const url = req.nextUrl.clone();
    url.pathname = "/admin/login";
    return NextResponse.redirect(url);
  }

  // Vérifier les permissions sur la page exacte
  const matchedPage = Object.keys(PAGE_PERMISSIONS).find(p => pathname.startsWith(p));
  if (matchedPage) {
    const allowed = PAGE_PERMISSIONS[matchedPage];
    if (!allowed.includes(staffRole)) {
      const url = req.nextUrl.clone();
      url.pathname = defaultRedirect(staffRole);
      return NextResponse.redirect(url);
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/admin/:path*"],
};
