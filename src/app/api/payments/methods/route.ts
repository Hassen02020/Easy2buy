/**
 * GET /api/payments/methods
 * Moyens de paiement d'avance réellement disponibles. Vide tant qu'aucun prestataire n'est activé.
 * Aucune donnée sensible : codes et libellés seulement.
 */
import { NextResponse } from "next/server";
import { PROVIDERS, advanceModelEnabled, advanceRequired, getEnabledProviders } from "@/lib/payments/providers";

export async function GET() {
  const enabled = new Set(getEnabledProviders().map((p) => p.code));
  return NextResponse.json({
    /** vrai = l'avance est exigée ET au moins un moyen opérationnel existe */
    advanceModel: advanceModelEnabled(),
    /** vrai = le commerce exige l'avance ; si advanceModel est faux, AUCUNE commande ne doit être prise */
    advanceRequired: advanceRequired(),
    advancePercent: 20,
    providers: PROVIDERS.filter((p) => enabled.has(p.code)).map((p) => ({ code: p.code, label: p.label })),
  });
}
