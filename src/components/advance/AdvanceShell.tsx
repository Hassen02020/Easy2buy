"use client";

/**
 * AdvanceShell — cadre des pages du parcours d'avance : en-tête de marque, sélecteur de langue FR/AR,
 * lien d'évitement, contenu centré mobile-first. Le sens d'écriture (dir) est appliqué au document par useLang.
 */
import { ShieldCheck } from "lucide-react";
import type { ReactNode } from "react";
import { ADVANCE_TEXT } from "@/lib/payments/advance-i18n";
import type { Lang } from "@/lib/payments/format";
import { cx } from "./ui";

export function LangToggle({ lang, setLang }: { lang: Lang; setLang: (l: Lang) => void }) {
  return (
    <div role="group" aria-label={ADVANCE_TEXT[lang].langLabel} className="flex overflow-hidden rounded-xl border border-white/40">
      {(["fr", "ar"] as const).map((l) => (
        <button key={l} type="button" lang={l} aria-pressed={lang === l} onClick={() => setLang(l)}
          className={cx("min-h-11 min-w-11 px-3 text-sm font-bold transition-colors",
            lang === l ? "bg-white text-brand-800" : "bg-transparent text-white hover:bg-white/15")}>
          {ADVANCE_TEXT[l].lang}
        </button>
      ))}
    </div>
  );
}

export function AdvanceShell({ lang, setLang, children }: { lang: Lang; setLang: (l: Lang) => void; children: ReactNode }) {
  const tx = ADVANCE_TEXT[lang];
  return (
    <div className="min-h-screen bg-gray-50 font-sans text-gray-900">
      <a href="#contenu" className="sr-only focus:not-sr-only focus:absolute focus:start-2 focus:top-2 focus:z-50 focus:rounded-lg focus:bg-white focus:px-4 focus:py-3 focus:font-bold focus:text-brand-800">
        {tx.skip}
      </a>
      <header className="bg-brand-700 text-white">
        <div className="mx-auto flex max-w-xl flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 py-3">
          <a href="/" className="flex min-h-11 items-center gap-2 text-xl font-extrabold tracking-tight">
            <ShieldCheck aria-hidden size={22} className="text-accent-300" /> Easy2Buy
          </a>
          <LangToggle lang={lang} setLang={setLang} />
        </div>
      </header>
      <main id="contenu" tabIndex={-1} className="mx-auto max-w-xl space-y-4 px-4 py-5 pb-16">
        {children}
      </main>
    </div>
  );
}
