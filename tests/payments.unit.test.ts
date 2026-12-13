/**
 * Tests unitaires du registre des prestataires et de la vérification de signature.
 * Exécution : npm run test:payments:unit (aucun accès base ni réseau).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  advanceModelEnabled, getEnabledProviders, getProvider, PROVIDERS, signSimulationBody, SIMULATION_SIGNATURE_HEADER,
} from "../src/lib/payments/providers";

const env = process.env as Record<string, string | undefined>;
const SECRET = "secret-de-simulation-0123456789";

async function withEnv<T>(vars: Record<string, string | undefined>, fn: () => T | Promise<T>): Promise<T> {
  const saved: Record<string, string | undefined> = {};
  for (const k of Object.keys(vars)) { saved[k] = env[k]; if (vars[k] === undefined) delete env[k]; else env[k] = vars[k]; }
  try { return await fn(); } finally {
    for (const k of Object.keys(saved)) { if (saved[k] === undefined) delete env[k]; else env[k] = saved[k]; }
  }
}

test("aucun prestataire réel n'est déclaré fonctionnel : tous « absent », sauf le simulateur de test", () => {
  assert.equal(PROVIDERS.filter((p) => p.integration === "functional").length, 0);
  assert.equal(PROVIDERS.filter((p) => p.integration === "partial").length, 0);
  const real = PROVIDERS.filter((p) => p.code !== "simulation");
  assert.ok(real.length >= 9);
  assert.ok(real.every((p) => p.integration === "absent"));
  assert.equal(PROVIDERS.find((p) => p.code === "simulation")?.integration, "simulation");
  for (const c of ["konnect", "flouci", "d17", "izi", "wafacash", "enda_tao", "clictopay", "gpg", "paymee"]) {
    assert.ok(PROVIDERS.some((p) => p.code === c), `${c} doit figurer au registre`);
  }
});

test("par défaut, aucun moyen de paiement n'est activé et le modèle avance est désactivé", async () => {
  await withEnv({ PAYMENT_PROVIDERS_ENABLED: undefined, ADVANCE_MODEL_ENABLED: undefined }, () => {
    assert.deepEqual(getEnabledProviders(), []);
    assert.equal(advanceModelEnabled(), false);
  });
});

test("activer un prestataire non intégré par variable d'environnement n'a aucun effet", async () => {
  await withEnv({ PAYMENT_PROVIDERS_ENABLED: "flouci,konnect,d17,paymee,clictopay", ADVANCE_MODEL_ENABLED: "1" }, () => {
    assert.deepEqual(getEnabledProviders(), []);
    assert.equal(advanceModelEnabled(), false, "le drapeau seul ne suffit pas sans prestataire réellement intégré");
    assert.equal(getProvider("flouci"), null);
  });
});

test("le simulateur n'est JAMAIS disponible en production", async () => {
  await withEnv({ NODE_ENV: "production", PAYMENT_PROVIDERS_ENABLED: "simulation", PAYMENT_SIMULATION_SECRET: SECRET, ADVANCE_MODEL_ENABLED: "1" }, () => {
    assert.deepEqual(getEnabledProviders(), []);
    assert.equal(advanceModelEnabled(), false);
  });
});

test("le simulateur exige un secret d'au moins 16 caractères", async () => {
  await withEnv({ NODE_ENV: "development", PAYMENT_PROVIDERS_ENABLED: "simulation", PAYMENT_SIMULATION_SECRET: "court" }, () => {
    assert.deepEqual(getEnabledProviders(), []);
  });
  await withEnv({ NODE_ENV: "development", PAYMENT_PROVIDERS_ENABLED: "simulation", PAYMENT_SIMULATION_SECRET: undefined }, () => {
    assert.deepEqual(getEnabledProviders(), []);
  });
});

test("hors production, avec secret et drapeau : le simulateur et le modèle avance sont actifs", async () => {
  await withEnv({ NODE_ENV: "development", PAYMENT_PROVIDERS_ENABLED: "simulation", PAYMENT_SIMULATION_SECRET: SECRET, ADVANCE_MODEL_ENABLED: "1" }, () => {
    assert.equal(getEnabledProviders().length, 1);
    assert.equal(advanceModelEnabled(), true);
  });
});

const body = JSON.stringify({
  eventId: "evt_1", type: "payment.succeeded", providerReference: "sim_abc", amountMillimes: 11980, currency: "TND",
});

async function provider() {
  return withEnv({ NODE_ENV: "development", PAYMENT_PROVIDERS_ENABLED: "simulation", PAYMENT_SIMULATION_SECRET: SECRET }, () => getProvider("simulation")!);
}

test("signature : notification authentique acceptée", async () => {
  const p = await provider();
  const h = new Headers({ [SIMULATION_SIGNATURE_HEADER]: signSimulationBody(body, SECRET) });
  const n = p.verifyNotification(body, h);
  assert.equal(n?.eventId, "evt_1");
  assert.equal(n?.amountMillimes, 11980);
});

test("signature : corps modifié, autre secret, en-tête absent ou vide → rejet", async () => {
  const p = await provider();
  const good = signSimulationBody(body, SECRET);
  const tampered = body.replace("11980", "1");
  assert.equal(p.verifyNotification(tampered, new Headers({ [SIMULATION_SIGNATURE_HEADER]: good })), null);
  assert.equal(p.verifyNotification(body, new Headers({ [SIMULATION_SIGNATURE_HEADER]: signSimulationBody(body, "autre-secret-0123456789") })), null);
  assert.equal(p.verifyNotification(body, new Headers()), null);
  assert.equal(p.verifyNotification(body, new Headers({ [SIMULATION_SIGNATURE_HEADER]: "" })), null);
  assert.equal(p.verifyNotification(body, new Headers({ [SIMULATION_SIGNATURE_HEADER]: good.slice(0, -2) })), null);
});

test("signature valide mais contenu invalide (JSON cassé, champ manquant, type inconnu, montant non entier) → rejet", async () => {
  const p = await provider();
  const sign = (b: string) => new Headers({ [SIMULATION_SIGNATURE_HEADER]: signSimulationBody(b, SECRET) });
  for (const bad of [
    "pas du json",
    JSON.stringify({ type: "payment.succeeded", providerReference: "x", amountMillimes: 1, currency: "TND" }),
    JSON.stringify({ eventId: "e", type: "payment.hacked", providerReference: "x", amountMillimes: 1, currency: "TND" }),
    JSON.stringify({ eventId: "e", type: "payment.succeeded", providerReference: "x", amountMillimes: 1.5, currency: "TND" }),
    JSON.stringify({ eventId: "e", type: "payment.succeeded", providerReference: "x", amountMillimes: "100", currency: "TND" }),
  ]) {
    assert.equal(p.verifyNotification(bad, sign(bad)), null, `contenu invalide accepté : ${bad}`);
  }
});
