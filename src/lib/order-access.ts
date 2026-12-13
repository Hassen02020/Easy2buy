/**
 * order-access.ts — second facteur du suivi public de commande.
 * Le numéro de commande est séquentiel (devinable) : le client doit aussi fournir
 * les 4 derniers chiffres du téléphone utilisé à la commande.
 */
import { timingSafeEqual } from "node:crypto";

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
