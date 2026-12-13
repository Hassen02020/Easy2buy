"use client";

/**
 * /commande/[token] — suivi du paiement de l'avance d'une commande (accès par jeton aléatoire).
 * Interroge le serveur ; l'état affiché vient UNIQUEMENT de la réponse serveur. Les paramètres d'URL ajoutés
 * par un prestataire au retour (success, status…) sont ignorés : ils ne prouvent rien.
 */
import { use, useCallback, useEffect, useRef, useState } from "react";
import { AdvanceShell } from "@/components/advance/AdvanceShell";
import { PaymentStatusPanel, type TrackLine } from "@/components/advance/PaymentStatusPanel";
import { Alert, Button, Skeleton, StepIndicator } from "@/components/advance/ui";
import { useAdvanceConfig } from "@/components/advance/useAdvanceConfig";
import { ADVANCE_TEXT } from "@/lib/payments/advance-i18n";
import type { CustomerPaymentView } from "@/lib/payments/customer-view";
import { useLang } from "@/lib/useLang";

interface TrackPayload { id: number; status: string; items: TrackLine[]; payment: CustomerPaymentView | null }
type Load =
  | { kind: "loading" }
  | { kind: "ok"; data: TrackPayload }
  | { kind: "notfound" }
  | { kind: "error"; reason: "network" | "tooMany" };

const POLL_MS = 5000;
const POLLING_STATES = new Set(["awaiting", "processing"]);

export default function CommandePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const { lang, setLang } = useLang();
  const tx = ADVANCE_TEXT[lang];
  const cfg = useAdvanceConfig();

  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [paying, setPaying] = useState(false);
  const [payError, setPayError] = useState<string | null>(null);
  const [returned, setReturned] = useState(false);
  const payLock = useRef(false); // anti double soumission

  const fetchOrder = useCallback(async () => {
    try {
      const r = await fetch(`/api/track/${encodeURIComponent(token)}`, { cache: "no-store" });
      if (r.status === 404) return setLoad({ kind: "notfound" });
      if (r.status === 429) return setLoad((p) => (p.kind === "ok" ? p : { kind: "error", reason: "tooMany" }));
      if (!r.ok) return setLoad((p) => (p.kind === "ok" ? p : { kind: "error", reason: "network" }));
      setLoad({ kind: "ok", data: await r.json() });
    } catch {
      setLoad((p) => (p.kind === "ok" ? p : { kind: "error", reason: "network" }));
    }
  }, [token]);

  // Retour éventuel du prestataire : on le signale, sans jamais s'en servir comme preuve
  useEffect(() => { setReturned(window.location.search.length > 1); }, []);

  useEffect(() => { fetchOrder(); }, [fetchOrder]);

  // Interrogation tant que le paiement n'est pas définitif ; suspendue quand l'onglet est caché
  const state = load.kind === "ok" ? load.data.payment?.state : undefined;
  useEffect(() => {
    if (!state || !POLLING_STATES.has(state)) return;
    const id = setInterval(() => { if (document.visibilityState === "visible") fetchOrder(); }, POLL_MS);
    return () => clearInterval(id);
  }, [state, fetchOrder]);

  async function pay(provider: string) {
    if (payLock.current) return;
    payLock.current = true;
    setPaying(true);
    setPayError(null);
    try {
      const r = await fetch(`/api/track/${encodeURIComponent(token)}/pay`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ provider }),
      });
      const j = await r.json().catch(() => ({}));
      if (r.status === 429) setPayError(tx.errors.tooMany);
      else if (!r.ok) setPayError(r.status === 422 ? tx.methods.noneTitle : tx.errors.generic);
      else if (typeof j.redirectUrl === "string" && j.redirectUrl.startsWith("https://")) {
        window.location.assign(j.redirectUrl); // le client paie chez le prestataire ; la confirmation viendra du serveur
        return;
      }
      await fetchOrder();
    } catch {
      setPayError(tx.errors.network);
    } finally {
      setPaying(false);
      payLock.current = false;
    }
  }

  const currentStep = state === "confirmed" ? 2 : 1;

  return (
    <AdvanceShell lang={lang} setLang={setLang}>
      <h1 className="sr-only">Easy2Buy — {tx.steps[1]}</h1>
      {load.kind === "loading" && (
        <div aria-busy="true" className="space-y-3" data-testid="page-loading">
          <p className="sr-only">{tx.recap.loading}</p>
          <Skeleton className="h-20" /><Skeleton className="h-48" />
        </div>
      )}
      {load.kind === "notfound" && <Alert tone="danger" title={tx.errors.invalidLink} testId="invalid-link" />}
      {load.kind === "error" && (
        <div className="space-y-3" data-testid="load-error">
          <Alert tone="danger" title={load.reason === "tooMany" ? tx.errors.tooMany : tx.errors.network} />
          <Button variant="ghost" onClick={fetchOrder}>{tx.cta.retry}</Button>
        </div>
      )}
      {load.kind === "ok" && (
        <>
          {load.data.payment ? (
            <>
              <StepIndicator steps={[...tx.steps]} current={currentStep} label={tx.steps[1]} />
              <PaymentStatusPanel
                lang={lang} orderId={load.data.id} payment={load.data.payment} items={load.data.items ?? []}
                methods={cfg.methods} onPay={pay} paying={paying} error={payError} returnedFromProvider={returned}
              />
            </>
          ) : (
            // Commande historique (paiement intégral à la livraison) : aucune vue d'avance
            <Alert tone="info" title={`#${load.data.id}`} testId="legacy-order">
              <a className="font-bold underline" href={`/suivi?t=${encodeURIComponent(token)}`}>{ADVANCE_TEXT[lang].cta.retry}</a>
            </Alert>
          )}
        </>
      )}
    </AdvanceShell>
  );
}
