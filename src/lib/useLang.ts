"use client";

import { useCallback, useEffect, useState } from "react";
import type { Lang } from "./i18n";

const KEY = "easy2buy_lang";
const EVENT = "easy2buy:lang";

/** Applique la langue ET le sens d'écriture au document (RTL pour l'arabe). */
export function applyLang(l: Lang) {
  document.documentElement.lang = l;
  document.documentElement.dir = l === "ar" ? "rtl" : "ltr";
}

/**
 * Langue de l'interface : mémorisée, appliquée au document dès le chargement (le sens RTL est donc réel dès le
 * premier affichage, pas seulement après un clic) et synchronisée entre tous les composants de la page.
 */
export function useLang() {
  const [lang, setLangState] = useState<Lang>("fr");

  useEffect(() => {
    const saved = localStorage.getItem(KEY);
    if (saved === "ar" || saved === "fr") {
      setLangState(saved);
      applyLang(saved);
    }
    const onChange = (e: Event) => {
      const l = (e as CustomEvent<Lang>).detail;
      if (l === "ar" || l === "fr") setLangState(l);
    };
    window.addEventListener(EVENT, onChange);
    return () => window.removeEventListener(EVENT, onChange);
  }, []);

  const setLang = useCallback((l: Lang) => {
    setLangState(l);
    localStorage.setItem(KEY, l);
    applyLang(l);
    window.dispatchEvent(new CustomEvent<Lang>(EVENT, { detail: l }));
  }, []);

  return { lang, setLang, isRtl: lang === "ar" };
}
