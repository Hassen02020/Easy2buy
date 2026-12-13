"use client";

/**
 * AdvanceCheckoutStep — étape de paiement du parcours de commande (avance de 20 %).
 * Les montants viennent du devis SERVEUR (`/api/checkout/quote`). Le navigateur n'envoie ni ne calcule aucun montant :
 * il n'envoie que les articles, la ville et le moyen de paiement choisi.
 */
import { ChevronLeft, LockKeyhole } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { ADVANCE_TEXT } from "@/lib/payments/advance-i18n";
import { formatMoney, type Lang } from "@/lib/payments/format";
import type { Quote } from "@/lib/payments/quote";
import { AdvanceBreakdown } from "./AdvanceBreakdown";
import { AdvanceExplainer } from "./AdvanceExplainer";
import { PaymentMethodPicker, type MethodOption } from "./PaymentMethodPicker";
import { Alert, Button, Skeleton } from "./ui";

type QuoteState = { status: "loading" } | { status: "ok"; quote: Quote } | { status: "error"; code: "stock" | "network" | "generic" };

export function AdvanceCheckoutStep({ lang, items, city, methods, onBack, onSubmit, submitting, error }: {
  lang: Lang;
  items: { productId: number; quantity: number }[];
  city: string;
  methods: MethodOption[];
  onBack?: () => void;
  onSubmit: (provider: string) => Promise<void> | void;
  submitting: boolean;
  error: string | null;
}) {
  const tx = ADVANCE_TEXT[lang];
  const [quote, setQuote] = useState<QuoteState>({ status: "loading" });
  const [provider, setProvider] = useState<string | null>(methods.length === 1 ? methods[0].code : null);
  const lock = useRef(false); // protection contre la double soumission (double clic, double tap)
  const itemsKey = JSON.stringify(items);

  const load = useCallback(async () => {
    setQuote({ status: "loading" });
    try {
      const r = await fetch("/api/checkout/quote", {
        method: "POST", headers: { "Content-Type": "application/json" }, cache: "no-store",
        body: JSON.stringify({ items: JSON.parse(itemsKey), city }),
      });
      if (r.status === 409) return setQuote({ status: "error", code: "stock" });
      if (!r.ok) return setQuote({ status: "error", code: "generic" });
      setQuote({ status: "ok", quote: await r.json() });
    } catch {
      setQuote({ status: "error", code: "network" });
    }
  }, [itemsKey, city]);

  useEffect(() => { load(); }, [load]);

  // Libère le verrou lorsque le parent a terminé (succès ou erreur)
  useEffect(() => { if (!submitting) lock.current = false; }, [submitting]);

  const q = quote.status === "ok" ? quote.quote : null;
  const noMethod = methods.length === 0;
  const canPay = !!q && !!provider && !noMethod && !submitting;

  async function submit() {
    if (!canPay || lock.current) return;
    lock.current = true;
    await onSubmit(provider!);
  }

  return (
    <div className="space-y-4" data-testid="advance-step">
      <div className="flex items-center gap-2">
        {onBack && (
          <button type="button" onClick={onBack} aria-label={tx.cta.back}
            className="flex h-11 w-11 items-center justify-center rounded-xl text-brand-800 hover:bg-brand-50">
            <ChevronLeft aria-hidden size={22} className="rtl:rotate-180" />
          </button>
        )}
        <h2 className="text-xl font-extrabold text-gray-900">{tx.steps[1]}</h2>
      </div>

      {quote.status === "loading" && (
        <div aria-busy="true" aria-live="polite" data-testid="quote-loading" className="space-y-3">
          <p className="sr-only">{tx.recap.loading}</p>
          <Skeleton className="h-40" /><Skeleton className="h-24" />
        </div>
      )}

      {quote.status === "error" && (
        <div className="space-y-3" data-testid="quote-error">
          <Alert tone="danger" title={quote.code === "stock" ? tx.errors.stock : quote.code === "network" ? tx.errors.network : tx.recap.error} />
          <Button variant="ghost" onClick={load}>{tx.recap.retry}</Button>
        </div>
      )}

      {/* Aucun moyen opérationnel : le message explicite passe AVANT le récapitulatif pour ne pas laisser croire que le paiement est possible */}
      {q && noMethod && <PaymentMethodPicker methods={methods} value={null} onChange={setProvider} lang={lang} />}

      {q && (
        <>
          <AdvanceBreakdown
            lang={lang}
            data={{
              lines: q.lines.map((l) => ({ name: l.name, quantity: l.quantity, lineTotalMillimes: l.lineTotalMillimes })),
              productsSubtotalMillimes: q.productsSubtotalMillimes, discountMillimes: q.discountMillimes,
              deliveryFeeMillimes: q.deliveryFeeMillimes, deliveryZone: q.deliveryZone, totalMillimes: q.totalMillimes,
              advanceMillimes: q.advanceMillimes, dueAtDeliveryMillimes: q.dueAtDeliveryMillimes,
            }}
          />
          <AdvanceExplainer lang={lang} dueAtDeliveryMillimes={q.dueAtDeliveryMillimes} />
          {!noMethod && <PaymentMethodPicker methods={methods} value={provider} onChange={setProvider} lang={lang} disabled={submitting} />}
        </>
      )}

      {error && <Alert tone="danger" title={error} testId="submit-error" />}

      {/* Aucun bouton de paiement tant qu'aucun moyen réel n'est disponible */}
      {q && !noMethod && (
        <div className="space-y-2">
          <Button variant="accent" onClick={submit} loading={submitting} disabled={!canPay} data-testid="pay-button">
            {submitting ? tx.cta.busy : tx.cta.pay(formatMoney(q.advanceMillimes, lang))}
          </Button>
          <p className="flex items-center justify-center gap-2 text-xs text-gray-700"><LockKeyhole aria-hidden size={14} />{tx.trust}</p>
        </div>
      )}
    </div>
  );
}
