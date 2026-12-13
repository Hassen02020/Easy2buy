/** password.ts — hachage scrypt (Node uniquement). Format : scrypt$<salt hex>$<hash hex> */
import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

const KEYLEN = 64;

export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, KEYLEN);
  return `scrypt$${salt.toString("hex")}$${hash.toString("hex")}`;
}

/** Calcule toujours un scrypt, même si le hash est absent, pour limiter les écarts de durée. */
export function verifyPassword(password: string, stored: string | null | undefined): boolean {
  const parts = (stored ?? "").split("$");
  const valid = parts.length === 3 && parts[0] === "scrypt";
  const salt = Buffer.from(valid ? parts[1] : "00".repeat(16), "hex");
  const expected = Buffer.from(valid ? parts[2] : "00".repeat(KEYLEN), "hex");
  const actual = scryptSync(password, salt, expected.length || KEYLEN);
  return valid && expected.length === actual.length && timingSafeEqual(expected, actual);
}
