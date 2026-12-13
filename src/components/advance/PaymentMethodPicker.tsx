"use client";

/**
 * PaymentMethodPicker — choix du moyen de paiement de l'avance.
 * N'affiche QUE les moyens renvoyés par `/api/payments/methods` (réellement configurés et opérationnels).
 * Aucun moyen ⇒ état explicite, sans bouton de paiement. Architecture extensible : un nouveau prestataire
 * apparaît automatiquement dès que le serveur le déclare ; aucune liste codée en dur ici.
 */
import { CreditCard, ShieldAlert } from "lucide-react";
import { ADVANCE_TEXT } from "@/lib/payments/advance-i18n";
import type { Lang } from "@/lib/payments/format";
import { Alert, Card, cx } from "./ui";

export interface MethodOption { code: string; label: string }

export function PaymentMethodPicker({ methods, value, onChange, lang, disabled }: {
  methods: MethodOption[]; value: string | null; onChange: (code: string) => void; lang: Lang; disabled?: boolean;
}) {
  const tx = ADVANCE_TEXT[lang].methods;

  if (methods.length === 0) {
    return (
      <div data-testid="no-method" className="space-y-3">
        <Alert tone="warning" title={tx.noneTitle}>{tx.noneBody}</Alert>
        <p className="flex items-center gap-2 text-xs text-gray-600"><ShieldAlert aria-hidden size={14} />{ADVANCE_TEXT[lang].trust}</p>
      </div>
    );
  }

  return (
    <Card as="div" data-testid="method-picker">
      <fieldset disabled={disabled} className="min-w-0">
        <legend className="mb-1 text-lg font-extrabold text-brand-800">{tx.title}</legend>
        <p className="mb-3 text-sm text-gray-700">{tx.hint}</p>
        <div role="radiogroup" aria-label={tx.title} className="grid grid-cols-1 gap-2 [&>*]:min-w-0">
          {methods.map((m) => {
            const selected = value === m.code;
            return (
              <label key={m.code}
                className={cx("flex min-h-14 cursor-pointer items-center gap-3 rounded-xl border-2 px-4 py-3 transition-colors focus-within:outline focus-within:outline-[3px] focus-within:outline-accent-500",
                  selected ? "border-brand-700 bg-brand-50" : "border-gray-200 bg-white hover:border-brand-300")}>
                <input type="radio" name="advance-method" value={m.code} checked={selected} onChange={() => onChange(m.code)}
                  className="h-5 w-5 shrink-0 accent-[#003878]" />
                <CreditCard aria-hidden size={20} className="shrink-0 text-brand-700" />
                <span className="min-w-0 text-start text-base font-semibold text-gray-900">{m.label}</span>
              </label>
            );
          })}
        </div>
      </fieldset>
    </Card>
  );
}
