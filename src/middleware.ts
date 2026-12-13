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
import { SESSION_COOKIE, verifySession } from "@/lib/auth-token";
import { ADMIN_PATH_HEADER, allowedRolesFor, defaultAdminRedirect } from "@/lib/page-permissions";

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  // Le chemin est transmis au layout /admin (contrôle serveur revérifié en base)
  const forward = new Headers(req.headers);
  forward.set(ADMIN_PATH_HEADER, pathname);
  const pass = () => NextResponse.next({ request: { headers: forward } });

  // Laisser passer login et API
  if (pathname === "/admin/login" || pathname.startsWith("/api/")) {
    return pass();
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

  // Vérifier les permissions (préfixe le plus long)
  const allowed = allowedRolesFor(pathname);
  if (allowed && !allowed.includes(staffRole)) {
    const url = req.nextUrl.clone();
    url.pathname = defaultAdminRedirect(staffRole);
    return NextResponse.redirect(url);
  }

  return pass();
}

export const config = {
  matcher: ["/admin/:path*"],
};
