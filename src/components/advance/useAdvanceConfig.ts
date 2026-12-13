"use client";

import { useEffect, useState } from "react";
import type { MethodOption } from "./PaymentMethodPicker";

export interface AdvanceConfig {
  /** false tant que la configuration n'est pas chargée */
  ready: boolean;
  /** le commerce exige l'avance de 20 % */
  advanceRequired: boolean;
  /** l'avance est exigée ET au moins un moyen opérationnel existe */
  advanceModel: boolean;
  methods: MethodOption[];
  failed: boolean;
}

/** Charge les moyens de paiement réellement disponibles (jamais une liste codée en dur). */
export function useAdvanceConfig(): AdvanceConfig {
  const [cfg, setCfg] = useState<AdvanceConfig>({ ready: false, advanceRequired: false, advanceModel: false, methods: [], failed: false });
  useEffect(() => {
    let alive = true;
    fetch("/api/payments/methods", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("methods"))))
      .then((j) => alive && setCfg({
        ready: true, failed: false,
        advanceRequired: j.advanceRequired === true,
        advanceModel: j.advanceModel === true,
        methods: Array.isArray(j.providers) ? j.providers : [],
      }))
      .catch(() => alive && setCfg({ ready: true, failed: true, advanceRequired: false, advanceModel: false, methods: [] }));
    return () => { alive = false; };
  }, []);
  return cfg;
}
