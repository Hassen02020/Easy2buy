/**
 * providers.ts — registre des prestataires de paiement et interface commune.
 *
 * État d'intégration (honnête, à jour de ce dépôt) :
 *   functional  : intégration réellement fonctionnelle, vérifiée avec preuve  → AUCUN
 *   partial     : intégration partielle
 *   simulation  : simulateur local de test (jamais actif en production)
 *   absent      : aucune intégration dans le code
 * Un prestataire « absent » ne peut pas être activé, même par variable d'environnement.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { randomBytes } from "node:crypto";

export type IntegrationState = "functional" | "partial" | "simulation" | "absent";

export interface ProviderInfo {
  code: string;
  label: string;
  integration: IntegrationState;
  /** à confirmer avant toute intégration réelle */
  toConfirm: string;
}

const TO_CONFIRM = "Conditions commerciales, frais, accès API/sandbox, confirmation serveur, remboursement par API : à confirmer par écrit.";

export const PROVIDERS: ProviderInfo[] = [
  { code: "konnect",   label: "Konnect",                  integration: "absent", toConfirm: TO_CONFIRM },
  { code: "flouci",    label: "Flouci",                   integration: "absent", toConfirm: TO_CONFIRM },
  { code: "d17",       label: "D17 / e-Dinar",            integration: "absent", toConfirm: TO_CONFIRM },
  { code: "izi",       label: "IZI / Zitouna Payment",    integration: "absent", toConfirm: TO_CONFIRM },
  { code: "wafacash",  label: "Wafacash",                 integration: "absent", toConfirm: TO_CONFIRM },
  { code: "enda_tao",  label: "Enda Tao",                 integration: "absent", toConfirm: TO_CONFIRM },
  { code: "clictopay", label: "ClicToPay / carte bancaire", integration: "absent", toConfirm: TO_CONFIRM },
  { code: "gpg",       label: "GpgCheckout",              integration: "absent", toConfirm: TO_CONFIRM },
  { code: "paymee",    label: "Paymee",                   integration: "absent", toConfirm: TO_CONFIRM + " Disponibilité du service à confirmer." },
  { code: "simulation", label: "Simulation (test)",       integration: "simulation", toConfirm: "Test uniquement : jamais en production." },
];

// ── Interface commune ───────────────────────────────────────────────────────

export type NotificationType = "payment.succeeded" | "payment.failed" | "payment.processing" | "payment.cancelled";

export interface ParsedNotification {
  /** identifiant unique de l'événement chez le prestataire (idempotence) */
  eventId: string;
  type: NotificationType;
  providerReference: string;
  amountMillimes: number;
  currency: string;
}

export interface CreatePaymentInput {
  transactionId: number;
  orderId: number;
  amountMillimes: number;
  currency: "TND";
}

export interface PaymentProvider {
  code: string;
  createPayment(input: CreatePaymentInput): Promise<{ providerReference: string; redirectUrl?: string }>;
  /**
   * Vérifie l'authenticité d'une notification SERVEUR du prestataire (signature, secret partagé…).
   * Retourne null si elle n'est pas authentique. Ne jamais se fier à une redirection du navigateur.
   */
  verifyNotification(rawBody: string, headers: Headers): ParsedNotification | null;
  /** Remboursement par API ; null si le prestataire ne le permet pas (remboursement manuel). */
  refund?(input: { providerReference: string; amountMillimes: number; idempotencyKey: string }): Promise<{ providerRefundReference: string }>;
}

// ── Simulateur (test uniquement) ─────────────────────────────────────────────

export const SIMULATION_SIGNATURE_HEADER = "x-simulation-signature";

export function signSimulationBody(rawBody: string, secret: string): string {
  return createHmac("sha256", secret).update(rawBody).digest("hex");
}

function simulationProvider(secret: string): PaymentProvider {
  return {
    code: "simulation",
    async createPayment() {
      return { providerReference: `sim_${randomBytes(9).toString("hex")}` };
    },
    verifyNotification(rawBody, headers) {
      const given = headers.get(SIMULATION_SIGNATURE_HEADER) ?? "";
      const expected = signSimulationBody(rawBody, secret);
      const a = Buffer.from(given);
      const b = Buffer.from(expected);
      if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
      try {
        const j = JSON.parse(rawBody) as Partial<ParsedNotification>;
        const types = ["payment.succeeded", "payment.failed", "payment.processing", "payment.cancelled"];
        if (
          typeof j.eventId !== "string" || !j.eventId ||
          typeof j.providerReference !== "string" ||
          typeof j.type !== "string" || !types.includes(j.type) ||
          !Number.isSafeInteger(j.amountMillimes) || typeof j.currency !== "string"
        ) return null;
        return j as ParsedNotification;
      } catch {
        return null;
      }
    },
    async refund(input) {
      return { providerRefundReference: `simref_${input.idempotencyKey}` };
    },
  };
}

/**
 * Prestataires ACTIVABLES dans cet environnement :
 *  - uniquement ceux dont une intégration existe dans le code (aujourd'hui : le simulateur) ;
 *  - listés dans PAYMENT_PROVIDERS_ENABLED ;
 *  - le simulateur n'est JAMAIS disponible en production et exige PAYMENT_SIMULATION_SECRET (≥ 16 caractères).
 */
export function getEnabledProviders(): PaymentProvider[] {
  const wanted = (process.env.PAYMENT_PROVIDERS_ENABLED ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const out: PaymentProvider[] = [];
  for (const code of wanted) {
    if (code === "simulation") {
      const secret = process.env.PAYMENT_SIMULATION_SECRET ?? "";
      if (process.env.NODE_ENV !== "production" && secret.length >= 16) out.push(simulationProvider(secret));
    }
    // Aucun autre prestataire n'est intégré : ajouter ici UNIQUEMENT après preuve d'intégration.
  }
  return out;
}

export function getProvider(code: string): PaymentProvider | null {
  return getEnabledProviders().find((p) => p.code === code) ?? null;
}

/** L'avance de 20 % est-elle EXIGÉE par le commerce (drapeau) ? Indépendant de la disponibilité d'un prestataire. */
export function advanceRequired(): boolean {
  return process.env.ADVANCE_MODEL_ENABLED === "1";
}

/** L'avance en ligne est-elle activée ? Désactivé par défaut : aucun changement tant que ce n'est pas demandé. */
export function advanceModelEnabled(): boolean {
  return process.env.ADVANCE_MODEL_ENABLED === "1" && getEnabledProviders().length > 0;
}
