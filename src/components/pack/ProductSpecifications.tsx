"use client";

import { Card } from "@/components/advance/ui";
import { PACK_TEXT } from "@/lib/catalogue/text";
import type { PackData } from "@/lib/catalogue/types";
import type { Lang } from "@/lib/payments/format";

/** Caractéristiques : toute valeur inconnue est écrite « À renseigner » ; aucune valeur n'est inventée. */
export function ProductSpecifications({ pack, lang }: { pack: PackData; lang: Lang }) {
  const tx = PACK_TEXT[lang];
  const v = (x: string | number | null) => (x === null || x === "" ? <span className="font-semibold text-amber-800" data-testid="to-fill">{tx.toFill}</span> : <bdi>{x}</bdi>);
  return (
    <Card aria-labelledby="spec-h" data-testid="product-specifications">
      <h2 id="spec-h" className="text-xl font-bold text-brand-800">{tx.spec}</h2>
      <p className="mt-1 text-sm text-gray-600">{tx.specNote}</p>
      <div className="mt-3 space-y-4">
        {pack.articles_specifications.map((a) => (
          <div key={a.ref}>
            <h3 className="font-bold">{lang === "ar" ? a.nom_ar : a.nom_fr}</h3>
            <dl className="mt-1 grid grid-cols-[minmax(0,auto)_minmax(0,1fr)] gap-x-4 gap-y-1 break-words text-sm">
              <dt className="text-gray-600">{tx.brand}</dt><dd>{v(a.marque)}</dd>
              <dt className="text-gray-600">{tx.sku}</dt><dd>{v(a.sku_fournisseur)}</dd>
              <dt className="text-gray-600">{tx.material}</dt><dd>{v(a.matiere)}</dd>
              <dt className="text-gray-600">{tx.color}</dt><dd>{v(a.couleur)}</dd>
              <dt className="text-gray-600">{tx.dims}</dt><dd>{v(a.dimensions_mm)}</dd>
              <dt className="text-gray-600">{tx.weight}</dt><dd>{v(a.poids_g)}</dd>
              <dt className="text-gray-600">{tx.warranty}</dt><dd>{v(a.garantie)}</dd>
              {a.accessoires_non_inclus_fr.length > 0 && (<><dt className="text-gray-600">{tx.notIncluded}</dt><dd>{a.accessoires_non_inclus_fr.join(", ")}</dd></>)}
            </dl>
          </div>
        ))}
      </div>
    </Card>
  );
}
