"use client";

import { Card } from "@/components/advance/ui";
import { PACK_TEXT } from "@/lib/catalogue/text";
import type { PackData } from "@/lib/catalogue/types";
import type { Lang } from "@/lib/payments/format";

/** Composition exacte : une carte par article (nom, quantité, fonction, précautions). Rien d'autre n'est annoncé. */
export function ProductComposition({ pack, lang }: { pack: PackData; lang: Lang }) {
  const tx = PACK_TEXT[lang];
  const prec = (ref: string) => pack.articles_specifications.find((a) => a.ref === ref);
  return (
    <Card aria-labelledby="comp-h" data-testid="product-composition">
      <h2 id="comp-h" className="text-xl font-bold text-brand-800">{tx.composition} <span className="text-base font-normal text-gray-600">— {tx.articles(pack.composition.length)}</span></h2>
      <ul className="mt-3 space-y-3">
        {pack.composition.map((it) => (
          <li key={it.ref} className="rounded-xl border border-gray-200 p-3" data-testid="composition-item">
            <p className="font-bold">{lang === "ar" ? it.nom_ar : it.nom_fr}</p>
            <p className="text-sm text-gray-600">{tx.qty} : {lang === "ar" ? it.quantite_ar : it.quantite_fr}</p>
            <p className="mt-1 text-sm">{lang === "ar" ? it.fonction_ar : it.fonction_fr}</p>
            <p className="mt-1 text-sm text-amber-900"><b>{tx.precautions} :</b> {lang === "ar" ? prec(it.ref)?.precautions_ar : prec(it.ref)?.precautions_fr}</p>
          </li>
        ))}
      </ul>
    </Card>
  );
}
