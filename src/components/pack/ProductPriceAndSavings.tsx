"use client";

import { Amount } from "@/components/advance/ui";
import { PACK_TEXT } from "@/lib/catalogue/text";
import type { Lang } from "@/lib/payments/format";

/**
 * Prix, avance exacte et solde. Les montants viennent du serveur (fonctions d'argent entières) : ce composant
 * n'effectue AUCUN calcul. Une économie n'est affichée que si une valeur VÉRIFIÉE est fournie (aucune aujourd'hui).
 */
export function ProductPriceAndSavings({ lang, price, advance, productsBalance, verifiedSavings }: {
  lang: Lang; price: number; advance: number; productsBalance: number; verifiedSavings?: number | null;
}) {
  const tx = PACK_TEXT[lang];
  return (
    <div className="space-y-3" data-testid="price-and-savings">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 border-b border-gray-200 pb-2">
        <span className="font-semibold">{tx.price}</span>
        <span className="text-2xl font-extrabold" data-testid="ps-price"><Amount millimes={price} lang={lang} /></span>
      </div>
      {verifiedSavings != null && verifiedSavings > 0 && (
        <p className="text-sm font-semibold text-green-800" data-testid="ps-savings">{tx.savings} : <Amount millimes={verifiedSavings} lang={lang} /></p>
      )}
      <div className="rounded-xl border-2 border-accent-300 bg-accent-50 p-3" data-testid="ps-advance">
        <p className="text-sm font-bold text-accent-900">{tx.advanceTitle}</p>
        <p className="text-3xl font-extrabold break-words"><Amount millimes={advance} lang={lang} /></p>
        <p className="text-xs text-gray-700">{tx.advanceHelp}</p>
      </div>
      <div className="rounded-xl border-2 border-brand-200 bg-brand-50 p-3" data-testid="ps-balance">
        <p className="text-sm font-bold text-brand-900">{tx.balanceTitle}</p>
        <p className="text-2xl font-extrabold break-words"><Amount millimes={productsBalance} lang={lang} /></p>
        <p className="text-xs text-gray-700">{tx.deliveryFee} : {tx.deliveryFeeValue}</p>
      </div>
    </div>
  );
}
