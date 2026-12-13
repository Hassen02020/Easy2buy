"use client";

import { Clock, ShieldCheck, Truck, Wallet } from "lucide-react";
import { ADVANCE_TEXT } from "@/lib/payments/advance-i18n";
import { formatMoney, type Lang } from "@/lib/payments/format";
import { Card } from "./ui";

/** Les quatre points que le client doit comprendre avant de payer. */
export function AdvanceExplainer({ lang, dueAtDeliveryMillimes }: { lang: Lang; dueAtDeliveryMillimes: number }) {
  const tx = ADVANCE_TEXT[lang].explainer;
  const items = [
    { icon: <Wallet aria-hidden size={20} />, text: tx.points[0] },
    { icon: <ShieldCheck aria-hidden size={20} />, text: tx.points[1] },
    { icon: <Truck aria-hidden size={20} />, text: tx.points[2] },
    { icon: <Clock aria-hidden size={20} />, text: tx.points[3](formatMoney(dueAtDeliveryMillimes, lang)) },
  ];
  return (
    <Card aria-labelledby="explainer-title" data-testid="explainer">
      <h2 id="explainer-title" className="mb-3 text-lg font-extrabold text-brand-800">{tx.title}</h2>
      <ol className="space-y-3">
        {items.map((it, i) => (
          <li key={i} className="flex gap-3 text-sm leading-relaxed text-gray-900">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-700">{it.icon}</span>
            <span className="pt-1.5">{it.text}</span>
          </li>
        ))}
      </ol>
    </Card>
  );
}
