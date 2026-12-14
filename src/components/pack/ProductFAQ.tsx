"use client";

import { Card } from "@/components/advance/ui";
import { PACK_TEXT } from "@/lib/catalogue/text";
import type { PackData } from "@/lib/catalogue/types";
import type { Lang } from "@/lib/payments/format";

export function ProductFAQ({ faq, lang }: { faq: PackData["faq"]; lang: Lang }) {
  const tx = PACK_TEXT[lang];
  return (
    <Card aria-labelledby="faq-h" data-testid="product-faq">
      <h2 id="faq-h" className="text-xl font-bold text-brand-800">{tx.faq}</h2>
      <div className="mt-3 space-y-2">
        {faq.map((f, i) => (
          <details key={i} className="rounded-xl border border-gray-200 p-3">
            <summary className="min-h-11 cursor-pointer font-semibold">{f.q[lang]}</summary>
            <p className="mt-2 text-sm text-gray-700">{f.r[lang]}</p>
          </details>
        ))}
      </div>
    </Card>
  );
}
