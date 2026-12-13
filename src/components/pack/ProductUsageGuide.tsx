"use client";

import { Card } from "@/components/advance/ui";
import { PACK_TEXT } from "@/lib/catalogue/text";
import type { PackData } from "@/lib/catalogue/types";
import type { Lang } from "@/lib/payments/format";

/** Guide intégré + lien vers le PDF de la langue affichée. Consignes génériques, à confirmer avec les notices. */
export function ProductUsageGuide({ pack, lang }: { pack: PackData; lang: Lang }) {
  const tx = PACK_TEXT[lang]; const g = pack.guide;
  return (
    <Card aria-labelledby="guide-h" data-testid="product-guide">
      <h2 id="guide-h" className="text-xl font-bold text-brand-800">{tx.guide}</h2>
      <p className="mt-1 rounded-lg bg-amber-50 p-2 text-sm text-amber-900">{lang === "ar" ? g.note_ar : g.note_fr}</p>
      <p className="mt-3 text-sm"><b>{tx.assembly} :</b> {g.montage[lang]}</p>
      <div className="mt-3 space-y-2">
        {g.articles.map((a) => (
          <details key={a.ref} className="rounded-xl border border-gray-200 p-3">
            <summary className="min-h-11 cursor-pointer font-bold">{a.nom[lang]}</summary>
            <p className="mt-2 text-sm">{a.fonction[lang]}</p>
            <p className="mt-2 text-sm font-semibold">{tx.steps}</p>
            <ol className="list-decimal ps-5 text-sm">{a.etapes[lang].map((s, i) => <li key={i}>{s}</li>)}</ol>
            <p className="mt-2 text-sm"><b>{tx.care} :</b> {a.entretien[lang]}</p>
            <p className="mt-1 text-sm text-amber-900"><b>{tx.precautions} :</b> {a.precautions[lang]}</p>
          </details>
        ))}
      </div>
      <p className="mt-3 text-sm"><b>{tx.tips} :</b> {g.conseils[lang]}</p>
      <p className="mt-1 text-sm"><b>{tx.keep} :</b> {g.conservation[lang]}</p>
      <p className="mt-1 text-sm"><b>{tx.mistakes} :</b> {g.erreurs[lang]}</p>
      <p className="mt-1 text-sm"><b>{tx.trouble} :</b> {g.depannage[lang]}</p>
      <a href={`/packs/${pack.slug}/guide/guide-utilisation-${lang}.pdf`} className="mt-4 flex min-h-12 items-center justify-center rounded-xl border border-brand-200 bg-white px-4 py-3 font-bold text-brand-800 hover:bg-brand-50" data-testid="guide-pdf">
        {tx.download}
      </a>
    </Card>
  );
}
