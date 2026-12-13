"use client";

import { Alert, Card } from "@/components/advance/ui";
import { PACK_TEXT } from "@/lib/catalogue/text";
import type { Lang } from "@/lib/payments/format";
import { ProductPriceAndSavings } from "./ProductPriceAndSavings";

/**
 * Panneau de commande. Aucun faux bouton : tant que le pack n'est pas commandable (stock, coûts et composition
 * vérifiés), l'état est expliqué et la seule action proposée est une vraie navigation.
 * La confirmation d'une commande reste exclusivement une décision serveur.
 */
export function ProductOrderPanel({ lang, price, advance, productsBalance, orderable }: {
  lang: Lang; price: number; advance: number; productsBalance: number; orderable: boolean;
}) {
  const tx = PACK_TEXT[lang];
  return (
    <Card as="section" id="commande" aria-labelledby="order-h" className="space-y-4" data-testid="order-panel">
      <h2 id="order-h" className="text-xl font-bold text-brand-800">{tx.payment}</h2>
      <ProductPriceAndSavings lang={lang} price={price} advance={advance} productsBalance={productsBalance} />
      <p className="text-sm text-gray-700">{tx.confirm}</p>
      {orderable ? (
        <a href="/" className="flex min-h-12 items-center justify-center rounded-xl bg-accent-600 px-4 py-3 font-bold text-white hover:bg-accent-700" data-testid="order-cta">{tx.order}</a>
      ) : (
        <>
          <Alert tone="warning" title={tx.orderClosed} testId="order-closed">{tx.unavailableNote}</Alert>
          <a href="/packs" className="flex min-h-12 items-center justify-center rounded-xl border border-brand-200 bg-white px-4 py-3 font-bold text-brand-800 hover:bg-brand-50">{tx.backToPacks}</a>
        </>
      )}
    </Card>
  );
}
