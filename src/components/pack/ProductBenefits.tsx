"use client";

import { Card } from "@/components/advance/ui";
import { PACK_TEXT } from "@/lib/catalogue/text";
import type { PackData } from "@/lib/catalogue/types";
import type { Lang } from "@/lib/payments/format";

export function ProductBenefits({ pack, lang }: { pack: PackData; lang: Lang }) {
  const tx = PACK_TEXT[lang];
  return (
    <Card data-testid="product-benefits" aria-labelledby="benefits-h">
      <h2 id="benefits-h" className="text-xl font-bold text-brand-800">{tx.benefits}</h2>
      <ol className="mt-3 space-y-3">
        {pack.benefices[lang].map((b, i) => (
          <li key={i} className="flex items-start gap-3">
            <span aria-hidden className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-accent-600 text-sm font-bold text-white">{i + 1}</span>
            <span className="pt-0.5 text-base">{b}</span>
          </li>
        ))}
      </ol>
      <h3 className="mt-5 font-bold text-brand-800">{tx.discover}</h3>
      <p className="text-base text-gray-700">{pack.probleme[lang]}</p>
      <h3 className="mt-3 font-bold text-brand-800">{tx.forWho}</h3>
      <p className="text-base text-gray-700">{pack.public[lang]}</p>
      <h3 className="mt-3 font-bold text-brand-800">{tx.situations}</h3>
      <ul className="list-disc ps-5 text-base text-gray-700">
        {pack.situations[lang].map((s, i) => <li key={i}>{s}</li>)}
      </ul>
    </Card>
  );
}
