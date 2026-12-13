/**
 * auth-token.ts — jeton de session signé (HMAC-SHA256), compatible Edge et Node.
 * Format : base64url(payload JSON) + "." + base64url(signature)
 * Le secret vient de SESSION_SECRET. En production, sans secret, aucun jeton n'est
 * émis ni accepté (échec fermé).
 */
import type { StaffRole } from "@/db/schema";

export const SESSION_COOKIE = "e2b_session";
export const SESSION_TTL_SECONDS = 60 * 60 * 8;

export interface SessionPayload {
  sid: number;
  role: StaffRole;
  /** version du mot de passe : changer le mot de passe invalide toutes les sessions */
  pv: string;
  exp: number; // secondes epoch
}

const enc = new TextEncoder();
const dec = new TextDecoder();

function secret(): string | null {
  const s = process.env.SESSION_SECRET;
  if (s && s.length >= 32) return s;
  if (process.env.NODE_ENV !== "production") return "dev-only-secret-dev-only-secret-0000";
  return null;
}

function toB64Url(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromB64Url(s: string): Uint8Array {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (s.length % 4)) % 4);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function hmacKey(sec: string, usage: "sign" | "verify") {
  return crypto.subtle.importKey("raw", enc.encode(sec), { name: "HMAC", hash: "SHA-256" }, false, [usage]);
}

export async function signSession(sid: number, role: StaffRole, pv: string): Promise<string | null> {
  const sec = secret();
  if (!sec) return null;
  const payload: SessionPayload = { sid, role, pv, exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS };
  const body = toB64Url(enc.encode(JSON.stringify(payload)));
  const sig = await crypto.subtle.sign("HMAC", await hmacKey(sec, "sign"), enc.encode(body));
  return `${body}.${toB64Url(new Uint8Array(sig))}`;
}

export async function verifySession(token: string | undefined | null): Promise<SessionPayload | null> {
  const sec = secret();
  if (!sec || !token) return null;
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  try {
    const ok = await crypto.subtle.verify(
      "HMAC",
      await hmacKey(sec, "verify"),
      fromB64Url(sig) as BufferSource,
      enc.encode(body)
    );
    if (!ok) return null;
    const p = JSON.parse(dec.decode(fromB64Url(body))) as SessionPayload;
    if (!Number.isInteger(p.sid) || !["ADMIN", "AGENT", "LIVREUR"].includes(p.role)) return null;
    if (typeof p.exp !== "number" || typeof p.pv !== "string") return null;
    if (p.exp < Math.floor(Date.now() / 1000)) return null;
    return p;
  } catch {
    return null;
  }
}
