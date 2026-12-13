"use client";

import { Amount, Card } from "@/components/advance/ui";
import { PACK_TEXT } from "@/lib/catalogue/text";
import type { PackData } from "@/lib/catalogue/types";
import type { Lang } from "@/lib/payments/format";

/** Nom, accroche, prix et disponibilité réelle. L'ancre vers le paiement est une vraie navigation. */
export function ProductHero({ pack, lang, price, orderable }: { pack: PackData; lang: Lang; price: number; orderable: boolean }) {
  const tx = PACK_TEXT[lang];
  return (
    <Card as="div" className="space-y-3" data-testid="product-hero">
      <p className="text-sm font-semibold text-brand-700">{pack.univers} · {pack.sous_categorie}</p>
      <h1 className="text-3xl font-extrabold leading-tight text-brand-800">{pack.nom[lang]}</h1>
      <p className="text-lg text-gray-700">{pack.slogan[lang]}</p>
      <p className="text-base text-gray-600">{pack.description_courte[lang]}</p>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase text-gray-500">{tx.price}</p>
          <p className="text-4xl font-extrabold text-accent-700" data-testid="hero-price"><Amount millimes={price} lang={lang} /></p>
        </div>
        <p className={orderable ? "font-bold text-green-700" : "font-bold text-amber-800"} data-testid="hero-availability">
          {tx.availability} : {orderable ? "✓" : tx.unavailable}
        </p>
      </div>
      <a href="#commande" className="flex min-h-12 items-center justify-center rounded-xl bg-accent-600 px-4 py-3 text-center text-base font-bold text-white hover:bg-accent-700">
        {tx.seePayment}
      </a>
    </Card>
  );
}
