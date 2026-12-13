import { getPaymentSummary } from "@/lib/payments/service";
import { formatDt } from "@/lib/money";

const TX_STATUS_LABELS: Record<string, string> = {
  pending: "En attente",
  processing: "En cours",
  paid: "Payée",
  failed: "Échouée",
  cancelled: "Annulée",
  partially_refunded: "Remboursée en partie",
  refunded: "Remboursée",
};

/**
 * Panneau back-office du modèle « avance de 20 % » : tous les montants viennent des transactions
 * VÉRIFIÉES côté serveur, jamais d'une saisie. Composant serveur : aucun montant n'est modifiable ici.
 */
export default async function AdvancePaymentPanel({ orderId }: { orderId: number }) {
  const s = await getPaymentSummary(orderId);
  if (!s || s.model !== "ADVANCE_20") return null;

  const row = (label: string, value: string, strong = false) => (
    <div className="flex justify-between text-gray-600">
      <span>{label}</span>
      <span className={strong ? "font-bold text-gray-900" : "font-semibold text-gray-900"}>{value}</span>
    </div>
  );

  return (
    <div className="bg-white rounded-2xl border border-orange-200 p-5 shadow-sm space-y-3" data-testid="advance-panel">
      <h2 className="font-bold text-gray-800 text-sm uppercase tracking-wide">Avance de 20 % et solde</h2>

      {s.needsReview && (
        <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-2 text-sm text-red-700 font-semibold">
          Paiement à vérifier : {s.reviewReason}
        </div>
      )}

      <div className="text-sm space-y-2">
        {row("Montant total", formatDt(s.totalMillimes), true)}
        {row("Frais de livraison", formatDt(s.deliveryFeeMillimes))}
        {row("Avance attendue (20 % des produits)", formatDt(s.advanceExpectedMillimes))}
        {row("Avance effectivement reçue", formatDt(s.advanceReceivedMillimes))}
        <div className="flex justify-between border-t border-gray-100 pt-2 text-gray-600">
          <span>Solde restant</span>
          <span className="font-semibold text-gray-900">{formatDt(Math.max(0, s.totalMillimes - s.advanceReceivedMillimes - s.balanceCollectedMillimes))}</span>
        </div>
        <div className="flex justify-between rounded-xl bg-amber-50 px-3 py-2 text-amber-800">
          <span className="font-semibold">Montant que le livreur doit encaisser</span>
          <span className="font-extrabold" data-testid="due-at-delivery">{formatDt(s.dueAtDeliveryMillimes)}</span>
        </div>
      </div>

      <div className="border-t border-gray-100 pt-3">
        <p className="text-xs font-semibold text-gray-500 mb-2">Transactions</p>
        {s.transactions.length === 0 && <p className="text-xs text-gray-400">Aucune transaction.</p>}
        <ul className="space-y-1.5">
          {s.transactions.map((t) => (
            <li key={t.id} className="text-xs text-gray-600 flex flex-wrap justify-between gap-x-3">
              <span>
                #{t.id} · {t.kind === "ADVANCE" ? "Avance" : "Solde"} · {t.provider}
                {t.reference ? <span className="font-mono text-gray-400"> · {t.reference}</span> : null}
              </span>
              <span className="font-semibold">
                {formatDt(t.amountMillimes)} · {TX_STATUS_LABELS[t.status] ?? t.status}
                {t.refundedMillimes > 0 ? ` (remboursé ${formatDt(t.refundedMillimes)})` : ""}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
