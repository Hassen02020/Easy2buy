"use client";

import { Amount, Card } from "@/components/advance/ui";
import { PACK_TEXT } from "@/lib/catalogue/text";
import type { PackSummary } from "@/lib/catalogue/types";
import type { Lang } from "@/lib/payments/format";

export function RelatedPacks({ packs, lang }: { packs: PackSummary[]; lang: Lang }) {
  const tx = PACK_TEXT[lang];
  if (packs.length === 0) return null;
  return (
    <Card aria-labelledby="rel-h" data-testid="related-packs">
      <h2 id="rel-h" className="text-xl font-bold text-brand-800">{tx.related}</h2>
      <ul className="mt-3 space-y-2">
        {packs.map((p) => (
          <li key={p.slug}>
            <a href={`/packs/${p.slug}`} className="flex min-h-12 flex-wrap items-center justify-between gap-x-3 rounded-xl border border-gray-200 p-3 hover:bg-gray-50">
              <span className="font-bold text-brand-800">{p.nom[lang]}</span>
              <span className="text-sm"><Amount millimes={p.prix_millimes} lang={lang} /> · {tx.articles(p.articles)}</span>
            </a>
          </li>
        ))}
      </ul>
    </Card>
  );
}
