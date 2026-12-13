"use client";

/**
 * ui.tsx — briques de base de l'interface « avance de 20 % » (design system Easy2Buy).
 * Jetons : bleu `brand` (#003878) pour la confiance et les actions principales, `accent` orange pour l'avance à
 * payer maintenant. Propriétés logiques (ms-/me-/ps-/pe-/text-start) : la mise en page s'inverse seule en RTL.
 * Cibles tactiles ≥ 48 px, focus visible, aucune animation superflue.
 */
import { AlertTriangle, CheckCircle2, Info, Loader2, XCircle } from "lucide-react";
import type { ButtonHTMLAttributes, ReactNode } from "react";
import { formatMoney, type Lang } from "@/lib/payments/format";

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(" ");
}

export function Card({ children, className, as: Tag = "section", ...rest }: { children: ReactNode; className?: string; as?: "section" | "div" | "article" } & React.HTMLAttributes<HTMLElement>) {
  return (
    <Tag className={cx("rounded-2xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5", className)} {...rest}>
      {children}
    </Tag>
  );
}

/** Montant isolé (évite l'inversion des chiffres dans une phrase arabe). */
export function Amount({ millimes, lang, className }: { millimes: number; lang: Lang; className?: string }) {
  // Le montant peut passer à la ligne entre le nombre et l'unité (zoom du texte à 200 %), jamais au milieu des chiffres
  return <bdi className={cx("tabular-nums", className)}>{formatMoney(millimes, lang)}</bdi>;
}

type Tone = "info" | "success" | "warning" | "danger";
const TONES: Record<Tone, { box: string; icon: ReactNode }> = {
  info:    { box: "border-brand-200 bg-brand-50 text-brand-900", icon: <Info aria-hidden size={20} /> },
  success: { box: "border-green-300 bg-green-50 text-green-900", icon: <CheckCircle2 aria-hidden size={20} /> },
  warning: { box: "border-amber-300 bg-amber-50 text-amber-900", icon: <AlertTriangle aria-hidden size={20} /> },
  danger:  { box: "border-red-300 bg-red-50 text-red-900", icon: <XCircle aria-hidden size={20} /> },
};

/**
 * Message d'état. `danger` est annoncé immédiatement (role=alert) ; les autres poliment (role=status).
 * Un message de succès ne doit être rendu que lorsque la vérification serveur l'a établi.
 */
export function Alert({ tone, title, children, testId }: { tone: Tone; title: string; children?: ReactNode; testId?: string }) {
  const t = TONES[tone];
  return (
    <div role={tone === "danger" ? "alert" : "status"} data-testid={testId} data-tone={tone}
      className={cx("flex gap-3 rounded-xl border p-4", t.box)}>
      <span className="mt-0.5 shrink-0">{t.icon}</span>
      <div className="min-w-0 text-start">
        <p className="text-base font-bold leading-snug">{title}</p>
        {children && <div className="mt-1 text-sm leading-relaxed">{children}</div>}
      </div>
    </div>
  );
}

type Variant = "primary" | "accent" | "ghost";
const VARIANTS: Record<Variant, string> = {
  primary: "bg-brand-700 text-white hover:bg-brand-800 disabled:bg-gray-300 disabled:text-gray-600",
  // Texte blanc sur accent-600 : 5,2:1 (AA)
  accent: "bg-accent-600 text-white hover:bg-accent-700 disabled:bg-gray-300 disabled:text-gray-600",
  ghost: "border border-brand-200 bg-white text-brand-800 hover:bg-brand-50 disabled:text-gray-400",
};

export function Button({ variant = "primary", loading, children, className, disabled, ...rest }: { variant?: Variant; loading?: boolean } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      {...rest}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cx("inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl px-5 py-3 text-base font-bold transition-colors disabled:cursor-not-allowed", VARIANTS[variant], className)}
    >
      {loading && <Loader2 aria-hidden size={18} className="animate-spin motion-reduce:animate-none" />}
      {children}
    </button>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cx("animate-pulse rounded-lg bg-gray-200 motion-reduce:animate-none", className)} />;
}

/** Indicateur d'étapes (non interactif) : étape courante annoncée aux lecteurs d'écran. */
export function StepIndicator({ steps, current, label }: { steps: string[]; current: number; label: string }) {
  return (
    <nav aria-label={label}>
      <ol className="flex items-center gap-2">
        {steps.map((s, i) => {
          const done = i < current;
          const active = i === current;
          return (
            <li key={s} aria-current={active ? "step" : undefined} className="flex min-w-0 flex-1 items-center gap-2">
              <span className={cx("flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold",
                done ? "bg-brand-700 text-white" : active ? "bg-accent-600 text-white" : "bg-gray-200 text-gray-700")}>
                {i + 1}
              </span>
              <span className={cx("truncate text-xs font-semibold sm:text-sm", active ? "text-gray-900" : "text-gray-600")}>{s}</span>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
