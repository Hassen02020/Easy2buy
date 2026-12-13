/**
 * format.ts — affichage des montants (entiers en millimes) en français et en arabe.
 * Aucun calcul : seulement de la mise en forme de nombres déjà calculés par le serveur.
 * Chiffres latins dans les deux langues (usage courant en Tunisie) ; unité « DT » ou « د.ت ».
 */
export type Lang = "fr" | "ar";

/** « 11,98 » ou « 14,382 » : 2 décimales si le millime est nul, sinon 3. */
export function formatNumber(millimes: number): string {
  const sign = millimes < 0 ? "-" : "";
  const abs = Math.abs(Math.round(millimes));
  const whole = Math.floor(abs / 1000);
  const milli = abs % 1000;
  const frac = milli % 10 === 0 ? String(milli / 10).padStart(2, "0") : String(milli).padStart(3, "0");
  return `${sign}${whole},${frac}`;
}

export const UNIT: Record<Lang, string> = { fr: "DT", ar: "د.ت" };

/** FSI … PDI : isole le montant du texte environnant (évite l'inversion des chiffres dans une phrase arabe). */
const FSI = "⁨";
const PDI = "⁩";

export function formatMoney(millimes: number, lang: Lang): string {
  return `${FSI}${formatNumber(millimes)} ${UNIT[lang]}${PDI}`;
}
