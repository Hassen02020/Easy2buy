import { NextResponse } from "next/server";
import { SESSION_COOKIE } from "@/lib/auth-token";

export async function POST() {
  const res = NextResponse.json({ success: true });
  res.cookies.set(SESSION_COOKIE, "", { maxAge: 0, path: "/" });
  // Anciens cookies non signés : nettoyage
  res.cookies.set("staffId", "", { maxAge: 0, path: "/" });
  res.cookies.set("staffRole", "", { maxAge: 0, path: "/" });
  return res;
}
