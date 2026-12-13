import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { staff } from "@/db/schema";
import { eq } from "drizzle-orm";
import { defaultRedirect } from "@/lib/session";
import { verifyPassword } from "@/lib/password";
import { signSession, SESSION_COOKIE, SESSION_TTL_SECONDS } from "@/lib/auth-token";
import { clearFailures, clientIp, recentFailures, recordFailure } from "@/lib/throttle";

export const runtime = "nodejs";

const WINDOW_MS = 15 * 60 * 1000;
const MAX_PER_EMAIL = 5;
const MAX_PER_IP = 20;

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body.password === "string" ? body.password : "";
  if (!email || !password || password.length > 200 || email.length > 200) {
    return NextResponse.json({ error: "Email et mot de passe requis" }, { status: 400 });
  }

  const emailKey = `login:email:${email}`;
  const ipKey = `login:ip:${clientIp(req.headers)}`;

  const [emailFails, ipFails] = await Promise.all([
    recentFailures(emailKey, WINDOW_MS),
    recentFailures(ipKey, WINDOW_MS),
  ]);
  if (emailFails >= MAX_PER_EMAIL || ipFails >= MAX_PER_IP) {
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
    await Promise.all([recordFailure(emailKey, WINDOW_MS), recordFailure(ipKey, WINDOW_MS)]);
    return NextResponse.json({ error: "Identifiants invalides" }, { status: 401 });
  }

  const token = await signSession(member.id, member.role);
  if (!token) {
    console.error("SESSION_SECRET manquant ou trop court (32 caractères minimum).");
    return NextResponse.json({ error: "Configuration serveur incomplète" }, { status: 500 });
  }

  await clearFailures(emailKey);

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
