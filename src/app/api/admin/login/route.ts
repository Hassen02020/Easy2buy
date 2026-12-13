import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { staff } from "@/db/schema";
import { eq } from "drizzle-orm";
import { defaultRedirect } from "@/lib/session";
import { passwordVersion, verifyPassword } from "@/lib/password";
import { signSession, SESSION_COOKIE, SESSION_TTL_SECONDS } from "@/lib/auth-token";
import { clearKey, clientIp, consume } from "@/lib/throttle";

export const runtime = "nodejs";

const WINDOW_MS = 15 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
// Trois plafonds, tous comptés AVANT la vérification du mot de passe (donc atomiques) :
const MAX_PER_PAIR = 5;      // même adresse IP + même email : 5 essais / 15 min
const MAX_PER_IP = 20;       // même adresse IP, tous emails : 20 essais / 15 min
const MAX_PER_EMAIL = 100;   // même email, toutes adresses IP : 100 essais / heure
// Le blocage d'un email depuis UNE adresse ne verrouille donc pas le compte pour son propriétaire
// ailleurs ; verrouiller le compte exige 100 essais par heure répartis sur plusieurs adresses.

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const email =
    body && typeof body === "object" && typeof (body as { email?: unknown }).email === "string"
      ? (body as { email: string }).email.trim().toLowerCase()
      : "";
  const password =
    body && typeof body === "object" && typeof (body as { password?: unknown }).password === "string"
      ? (body as { password: string }).password
      : "";
  if (!email || !password || password.length > 200 || email.length > 200) {
    return NextResponse.json({ error: "Email et mot de passe requis" }, { status: 400 });
  }

  const ip = clientIp(req.headers);
  const pairKey = `login:pair:${ip}:${email}`;
  const emailKey = `login:email:${email}`;
  const ipKey = `login:ip:${ip}`;

  const [pairOk, ipOk, emailOk] = await Promise.all([
    consume(pairKey, WINDOW_MS, MAX_PER_PAIR),
    consume(ipKey, WINDOW_MS, MAX_PER_IP),
    consume(emailKey, HOUR_MS, MAX_PER_EMAIL),
  ]);
  if (!pairOk || !ipOk || !emailOk) {
    return NextResponse.json(
      { error: "Trop de tentatives. Réessayez dans 15 minutes." },
      { status: 429, headers: { "Retry-After": "900" } }
    );
  }

  const [member] = await db
    .select({ id: staff.id, role: staff.role, active: staff.active, passwordHash: staff.passwordHash })
    .from(staff)
    .where(eq(staff.email, email));

  const ok = verifyPassword(password, member?.passwordHash);
  if (!member || !member.active || !ok) {
    return NextResponse.json({ error: "Identifiants invalides" }, { status: 401 });
  }

  const token = await signSession(member.id, member.role, passwordVersion(member.passwordHash));
  if (!token) {
    console.error("SESSION_SECRET manquant ou trop court (32 caractères minimum).");
    return NextResponse.json({ error: "Configuration serveur incomplète" }, { status: 500 });
  }

  // Succès : on efface uniquement les compteurs propres à ce couple (IP, email) et à cet email.
  await Promise.all([clearKey(pairKey), clearKey(emailKey)]);

  const res = NextResponse.json({ success: true, role: member.role, redirect: defaultRedirect(member.role) });
  res.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });
  return res;
}
