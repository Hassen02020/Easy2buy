"use client";

/**
 * AdvanceBreakdown — récapitulatif de commande et répartition de l'avance de 20 %.
 * N'affiche que des montants déjà calculés par le serveur (devis ou commande) : aucun calcul financier ici.
 */
import { Banknote, Truck } from "lucide-react";
import { ADVANCE_TEXT } from "@/lib/payments/advance-i18n";
import type { Lang } from "@/lib/payments/format";
import { Amount, Card } from "./ui";

export interface BreakdownData {
  lines?: { name: string; quantity: number; lineTotalMillimes: number }[];
  productsSubtotalMillimes: number;
  discountMillimes?: number;
  deliveryFeeMillimes: number;
  deliveryZone?: string;
  totalMillimes: number;
  /** avance à payer maintenant (ou déjà reçue) */
  advanceMillimes: number;
  /** montant que le client remettra au livreur */
  dueAtDeliveryMillimes: number;
}

function Row({ label, children, strong }: { label: string; children: React.ReactNode; strong?: boolean }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 py-1.5">
      <dt className={strong ? "min-w-0 font-bold text-gray-900" : "min-w-0 text-gray-700"}>{label}</dt>
      <dd className={strong ? "ms-auto whitespace-nowrap text-end font-extrabold text-gray-900" : "ms-auto whitespace-nowrap text-end font-semibold text-gray-900"}>{children}</dd>
    </div>
  );
}

export function AdvanceBreakdown({ data, lang, advanceLabel, testId = "breakdown" }: { data: BreakdownData; lang: Lang; advanceLabel?: string; testId?: string }) {
  const tx = ADVANCE_TEXT[lang];
  return (
    <div className="space-y-3" data-testid={testId}>
      <Card aria-labelledby={`${testId}-title`}>
        <h2 id={`${testId}-title`} className="mb-2 text-lg font-extrabold text-brand-800">{tx.recap.title}</h2>

        {data.lines && data.lines.length > 0 && (
          <ul className="divide-y divide-gray-100" aria-label={tx.recap.title}>
            {data.lines.map((l, i) => (
              <li key={`${l.name}-${i}`} className="flex items-baseline justify-between gap-3 py-2 text-sm">
                <span className="min-w-0 text-gray-900">
                  <span className="font-semibold">{l.name}</span>
                  <span className="text-gray-600"> · {tx.recap.qty} <bdi>{l.quantity}</bdi></span>
                </span>
                <Amount millimes={l.lineTotalMillimes} lang={lang} className="font-semibold text-gray-900" />
              </li>
            ))}
          </ul>
        )}

        <dl className="mt-2 border-t border-gray-200 pt-2 text-sm">
          <Row label={tx.recap.subtotal}><Amount millimes={data.productsSubtotalMillimes} lang={lang} /></Row>
          {(data.discountMillimes ?? 0) > 0 && (
            <Row label={tx.recap.discounts}><span className="text-green-800">−<Amount millimes={data.discountMillimes!} lang={lang} /></span></Row>
          )}
          <Row label={tx.recap.delivery}><Amount millimes={data.deliveryFeeMillimes} lang={lang} /></Row>
          {data.deliveryZone && <p className="pb-1 text-xs text-gray-600">{tx.recap.zone(data.deliveryZone)}</p>}
          <div className="mt-1 border-t border-gray-200 pt-1.5 text-base">
            <Row label={tx.recap.total} strong><Amount millimes={data.totalMillimes} lang={lang} /></Row>
          </div>
        </dl>
      </Card>

      <p className="text-sm leading-relaxed text-gray-700">{tx.advance.rule}</p>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-2xl border-2 border-accent-300 bg-accent-50 p-4" data-testid={`${testId}-advance`}>
          <p className="flex items-center gap-2 text-sm font-bold text-accent-700"><Banknote aria-hidden size={18} />{advanceLabel ?? tx.advance.now}</p>
          <p className="mt-1 break-words text-2xl font-extrabold text-gray-900 sm:text-3xl"><Amount millimes={data.advanceMillimes} lang={lang} /></p>
        </div>
        <div className="rounded-2xl border-2 border-brand-200 bg-brand-50 p-4" data-testid={`${testId}-due`}>
          <p className="flex items-center gap-2 text-sm font-bold text-brand-800"><Truck aria-hidden size={18} />{tx.advance.atDelivery}</p>
          <p className="mt-1 break-words text-2xl font-extrabold text-gray-900 sm:text-3xl"><Amount millimes={data.dueAtDeliveryMillimes} lang={lang} /></p>
          <p className="mt-1 text-xs text-gray-700">{tx.advance.atDeliveryHint}</p>
        </div>
      </div>
    </div>
  );
}
