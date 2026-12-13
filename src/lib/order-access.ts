/**
 * order-access.ts — accès public à une commande (suivi, facture).
 *
 * Deux mécanismes :
 *  1. Jeton d'accès aléatoire (192 bits) remis au client à la commande : donne accès au suivi complet
 *     et à la facture. Impossible à deviner.
 *  2. Repli « numéro + 4 derniers chiffres du téléphone » : suivi d'état seulement, sans facture
 *     ni données personnelles complètes, avec limitation par commande ET par adresse IP.
 */
import { randomBytes, timingSafeEqual } from "node:crypto";

export function digitsOnly(value: string): string {
  return value.replace(/\D/g, "");
}

/** Vrai si `input` (4 chiffres) correspond aux 4 derniers chiffres de `customerPhone`. */
export function phoneLast4Matches(customerPhone: string, input: string | null | undefined): boolean {
  const given = digitsOnly(input ?? "");
  const real = digitsOnly(customerPhone).slice(-4);
  if (given.length !== 4 || real.length !== 4) return false;
  return timingSafeEqual(Buffer.from(given), Buffer.from(real));
}

/** Nouveau jeton d'accès : 24 octets aléatoires, encodés base64url (32 caractères). */
export function newAccessToken(): string {
  return randomBytes(24).toString("base64url");
}

/** Format attendu d'un jeton (évite des requêtes inutiles en base pour des valeurs absurdes). */
export function isPlausibleToken(token: string | null | undefined): token is string {
  return typeof token === "string" && /^[A-Za-z0-9_-]{32,64}$/.test(token);
}

/** Comparaison en temps constant. */
export function tokenMatches(stored: string | null | undefined, given: string | null | undefined): boolean {
  if (!stored || !given) return false;
  const a = Buffer.from(stored);
  const b = Buffer.from(given);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Masque un nom pour les réponses à faible garantie : « Ahmed Ben Ali » → « A*** ». */
export function maskName(name: string): string {
  const first = name.trim().charAt(0);
  return first ? `${first}***` : "***";
}
