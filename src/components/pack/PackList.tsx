"use client";

import { LangToggle } from "@/components/advance/AdvanceShell";
import { Alert, Amount, Card } from "@/components/advance/ui";
import { PACK_TEXT } from "@/lib/catalogue/text";
import type { PackSummary } from "@/lib/catalogue/types";
import { useLang } from "@/lib/useLang";

export function PackList({ packs, preview }: { packs: PackSummary[]; preview: boolean }) {
  const { lang, setLang } = useLang();
  const tx = PACK_TEXT[lang];
  return (
    <div className="min-h-screen break-words bg-gray-50 font-sans text-gray-900">
      <header className="bg-brand-700 text-white">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 py-3">
          <a href="/" className="flex min-h-11 items-center text-xl font-extrabold tracking-tight">Easy2Buy</a>
          <LangToggle lang={lang} setLang={setLang} />
        </div>
      </header>
      <main id="contenu" className="mx-auto max-w-3xl space-y-4 px-4 py-5 pb-16">
        <h1 className="text-3xl font-extrabold text-brand-800">{tx.listTitle}</h1>
        <p className="text-gray-700">{tx.listIntro}</p>
        {preview && <Alert tone="warning" title={tx.preview} testId="preview-banner">{tx.previewNote}</Alert>}
        <ul className="space-y-3">
          {packs.map((p) => (
            <li key={p.slug}>
              <Card as="article" className="space-y-1" data-testid="pack-card">
                <p className="text-xs font-semibold text-brand-700">{p.univers} · {tx.status[p.statut]}</p>
                <h2 className="text-xl font-bold text-brand-800">{p.nom[lang]}</h2>
                <p className="text-sm text-gray-700">{p.slogan[lang]}</p>
                <p className="text-sm"><Amount millimes={p.prix_millimes} lang={lang} /> · {tx.articles(p.articles)}</p>
                <a href={`/packs/${p.slug}`} className="mt-2 flex min-h-12 items-center justify-center rounded-xl border border-brand-200 bg-white px-4 py-3 font-bold text-brand-800 hover:bg-brand-50">{tx.seeLink}</a>
              </Card>
            </li>
          ))}
        </ul>
      </main>
    </div>
  );
}
