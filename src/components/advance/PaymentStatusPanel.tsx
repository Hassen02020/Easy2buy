"use client";

/**
 * PaymentStatusPanel — état de paiement de la commande tel que le client doit le voir.
 * Chaque état provient de `payment.state`, dérivé côté serveur de transactions VÉRIFIÉES.
 * Aucun succès n'est affiché en dehors de l'état « confirmed ».
 */
import { CheckCircle2, Hourglass, RefreshCw } from "lucide-react";
import { useState } from "react";
import { ADVANCE_TEXT } from "@/lib/payments/advance-i18n";
import type { CustomerPaymentView } from "@/lib/payments/customer-view";
import { formatMoney, type Lang } from "@/lib/payments/format";
import { AdvanceBreakdown } from "./AdvanceBreakdown";
import { PaymentMethodPicker, type MethodOption } from "./PaymentMethodPicker";
import { Alert, Amount, Button, Card } from "./ui";

export interface TrackLine { productName: string; quantity: number; lineTotal: string }

function toMillimes(decimal: string): number {
  const [w, f = ""] = String(decimal).split(".");
  return Number(w) * 1000 + Number(f.padEnd(3, "0").slice(0, 3));
}

export function PaymentStatusPanel({ lang, orderId, payment, items, methods, onPay, paying, error, returnedFromProvider }: {
  lang: Lang;
  orderId: number;
  payment: CustomerPaymentView;
  items: TrackLine[];
  methods: MethodOption[];
  onPay: (provider: string) => Promise<void> | void;
  paying: boolean;
  error: string | null;
  returnedFromProvider: boolean;
}) {
  const tx = ADVANCE_TEXT[lang];
  const st = tx.status[payment.state];
  const [provider, setProvider] = useState<string | null>(methods.length === 1 ? methods[0].code : null);

  const time = payment.deadline
    ? new Date(payment.deadline).toLocaleTimeString(lang === "ar" ? "ar-TN-u-nu-latn" : "fr-TN", { hour: "2-digit", minute: "2-digit" })
    : undefined;

  const lines = items.map((i) => ({ name: i.productName, quantity: i.quantity, lineTotalMillimes: toMillimes(i.lineTotal) }));
  const breakdown = {
    lines,
    productsSubtotalMillimes: payment.productsSubtotalMillimes,
    deliveryFeeMillimes: payment.deliveryFeeMillimes,
    totalMillimes: payment.totalMillimes,
    advanceMillimes: payment.advanceReceivedMillimes > 0 ? payment.advanceReceivedMillimes : payment.advanceRequiredMillimes,
    dueAtDeliveryMillimes: payment.dueAtDeliveryMillimes,
  };

  const canPay = payment.state === "awaiting" || payment.state === "failed";
  const productsBalance = Math.max(0, payment.dueAtDeliveryMillimes - payment.deliveryFeeMillimes);

  return (
    <div className="space-y-4" data-testid="status-panel" data-state={payment.state}>
      {returnedFromProvider && payment.state !== "confirmed" && (
        <Alert tone="info" title={tx.returnNotice} testId="return-notice" />
      )}

      <Alert tone={st.tone} title={st.title} testId="payment-state">
        {st.body({ time: payment.state === "awaiting" ? time && tx.deadline(time) : undefined })}
      </Alert>

      {payment.state === "processing" && (
        <p className="flex items-center justify-center gap-2 text-sm text-gray-700" aria-live="polite">
          <Hourglass aria-hidden size={16} /> <RefreshCw aria-hidden size={14} className="animate-spin motion-reduce:animate-none" />
        </p>
      )}

      {payment.state === "confirmed" && (
        <>
          <Card aria-labelledby="confirmed-title" data-testid="confirmed-details">
            <h2 id="confirmed-title" className="mb-2 flex items-center gap-2 text-lg font-extrabold text-green-900">
              <CheckCircle2 aria-hidden size={20} /> {tx.confirmed.orderNumber} <bdi>#{orderId}</bdi>
            </h2>
            <dl className="divide-y divide-gray-100 text-sm">
              <Detail label={tx.confirmed.advanceReceived} lang={lang} millimes={payment.advanceReceivedMillimes} testId="d-advance" />
              <Detail label={tx.confirmed.balanceLeft} lang={lang} millimes={productsBalance} testId="d-balance" />
              <Detail label={tx.confirmed.delivery} lang={lang} millimes={payment.deliveryFeeMillimes} testId="d-delivery" />
              <Detail label={tx.confirmed.handToCourier} lang={lang} millimes={payment.dueAtDeliveryMillimes} strong testId="d-hand" />
            </dl>
          </Card>
          <Card as="div" aria-labelledby="next-title">
            <h2 id="next-title" className="mb-2 text-lg font-extrabold text-brand-800">{tx.confirmed.nextTitle}</h2>
            <ol className="list-decimal space-y-1.5 ps-5 text-sm text-gray-900 marker:font-bold marker:text-brand-700">
              <li>{tx.confirmed.next[0]}</li>
              <li>{tx.confirmed.next[1]}</li>
              <li>{tx.confirmed.next[2](formatMoney(payment.dueAtDeliveryMillimes, lang))}</li>
            </ol>
          </Card>
        </>
      )}

      {(payment.state === "awaiting" || payment.state === "failed" || payment.state === "processing") && (
        <AdvanceBreakdown data={breakdown} lang={lang} />
      )}

      {canPay && (
        <>
          <PaymentMethodPicker methods={methods} value={provider} onChange={setProvider} lang={lang} disabled={paying} />
          {error && <Alert tone="danger" title={error} testId="pay-error" />}
          {methods.length > 0 && (
            <Button variant="accent" loading={paying} disabled={!provider || paying} data-testid="pay-button"
              onClick={() => provider && onPay(provider)}>
              {paying ? tx.cta.busy : payment.state === "failed"
                ? tx.cta.payAgain(formatMoney(payment.advanceRequiredMillimes, lang))
                : tx.cta.pay(formatMoney(payment.advanceRequiredMillimes, lang))}
            </Button>
          )}
        </>
      )}

      {(payment.state === "expired" || payment.state === "cancelled") && (
        <a href="/" className="inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-brand-700 px-5 py-3 text-base font-bold text-white hover:bg-brand-800">
          {tx.cta.newOrder}
        </a>
      )}
    </div>
  );
}

function Detail({ label, millimes, lang, strong, testId }: { label: string; millimes: number; lang: Lang; strong?: boolean; testId: string }) {
  return (
    <div className={strong ? "flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 py-2.5 text-base" : "flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 py-2"}>
      <dt className={strong ? "min-w-0 font-bold text-gray-900" : "min-w-0 text-gray-700"}>{label}</dt>
      <dd data-testid={testId} className={strong ? "ms-auto whitespace-nowrap text-end font-extrabold text-gray-900" : "ms-auto whitespace-nowrap text-end font-semibold text-gray-900"}>
        <Amount millimes={millimes} lang={lang} />
      </dd>
    </div>
  );
}
