/**
 * Tests unitaires de sécurité — exécution : npm run test:security:unit
 * Aucun accès base de données ni réseau.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { signSession, verifySession } from "../src/lib/auth-token";
import { hashPassword, passwordVersion, verifyPassword } from "../src/lib/password";
import { isPlausibleToken, maskName, newAccessToken, phoneLast4Matches, tokenMatches } from "../src/lib/order-access";

const SECRET = "x".repeat(40);
const env = process.env as Record<string, string | undefined>;

function withEnv<T>(vars: Record<string, string | undefined>, fn: () => Promise<T>): Promise<T> {
  const saved: Record<string, string | undefined> = {};
  for (const k of Object.keys(vars)) {
    saved[k] = env[k];
    if (vars[k] === undefined) delete env[k];
    else env[k] = vars[k];
  }
  return fn().finally(() => {
    for (const k of Object.keys(saved)) {
      if (saved[k] === undefined) delete env[k];
      else env[k] = saved[k];
    }
  });
}

test("jeton : signature puis vérification valides", async () => {
  await withEnv({ SESSION_SECRET: SECRET }, async () => {
    const t = await signSession(7, "AGENT", "pv");
    assert.ok(t);
    const p = await verifySession(t);
    assert.equal(p?.sid, 7);
    assert.equal(p?.role, "AGENT");
  });
});

test("jeton : charge modifiée (rôle ADMIN) rejetée", async () => {
  await withEnv({ SESSION_SECRET: SECRET }, async () => {
    const t = (await signSession(7, "LIVREUR", "pv"))!;
    const [, sig] = t.split(".");
    const forged = Buffer.from(JSON.stringify({ sid: 7, role: "ADMIN", exp: 9999999999 })).toString("base64url");
    assert.equal(await verifySession(`${forged}.${sig}`), null);
  });
});

test("jeton : signature d'un autre secret rejetée", async () => {
  let t: string | null = null;
  await withEnv({ SESSION_SECRET: "y".repeat(40) }, async () => { t = await signSession(1, "ADMIN", "pv"); });
  await withEnv({ SESSION_SECRET: SECRET }, async () => {
    assert.equal(await verifySession(t), null);
  });
});

test("jeton : expiré rejeté", async () => {
  await withEnv({ SESSION_SECRET: SECRET }, async () => {
    const body = Buffer.from(JSON.stringify({ sid: 1, role: "ADMIN", exp: 1 })).toString("base64url");
    const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const sig = Buffer.from(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body))).toString("base64url");
    assert.equal(await verifySession(`${body}.${sig}`), null);
  });
});

test("jeton : valeurs absentes ou mal formées rejetées", async () => {
  await withEnv({ SESSION_SECRET: SECRET }, async () => {
    for (const bad of [undefined, null, "", "abc", "a.b", "a.b.c", "1"]) {
      assert.equal(await verifySession(bad as string | undefined), null);
    }
  });
});

test("jeton : en production sans SESSION_SECRET, aucun jeton émis ni accepté (échec fermé)", async () => {
  let t: string | null = null;
  await withEnv({ SESSION_SECRET: SECRET }, async () => { t = await signSession(1, "ADMIN", "pv"); });
  await withEnv({ SESSION_SECRET: undefined, NODE_ENV: "production" }, async () => {
    assert.equal(await signSession(1, "ADMIN", "pv"), null);
    assert.equal(await verifySession(t), null);
  });
});

test("jeton : en production, un secret trop court est refusé", async () => {
  await withEnv({ SESSION_SECRET: "court", NODE_ENV: "production" }, async () => {
    assert.equal(await signSession(1, "ADMIN", "pv"), null);
  });
});

test("mot de passe : hachage scrypt, vérification correcte et incorrecte", () => {
  const h = hashPassword("un-mot-de-passe-solide");
  assert.match(h, /^scrypt\$[0-9a-f]{32}\$[0-9a-f]{128}$/);
  assert.equal(verifyPassword("un-mot-de-passe-solide", h), true);
  assert.equal(verifyPassword("autre", h), false);
});

test("mot de passe : deux hachages du même mot de passe diffèrent (sel)", () => {
  assert.notEqual(hashPassword("abc12345678x"), hashPassword("abc12345678x"));
});

test("mot de passe : hash absent ou invalide → refus", () => {
  assert.equal(verifyPassword("x", null), false);
  assert.equal(verifyPassword("x", ""), false);
  assert.equal(verifyPassword("x", "texte-en-clair"), false);
  assert.equal(verifyPassword("x", "scrypt$zz$zz"), false);
});

test("suivi : 4 derniers chiffres du téléphone", () => {
  assert.equal(phoneLast4Matches("+216 22 345 678", "5678"), true);
  assert.equal(phoneLast4Matches("22345678", "56 78"), true);
  assert.equal(phoneLast4Matches("22345678", "5679"), false);
  assert.equal(phoneLast4Matches("22345678", ""), false);
  assert.equal(phoneLast4Matches("22345678", null), false);
  assert.equal(phoneLast4Matches("22345678", "678"), false);
  assert.equal(phoneLast4Matches("22345678", "345678"), false);
  assert.equal(phoneLast4Matches("12", "0012"), false);
});

test("jeton d'accès : 192 bits, forme valide, unique, comparaison en temps constant", () => {
  const a = newAccessToken();
  const b = newAccessToken();
  assert.match(a, /^[A-Za-z0-9_-]{32}$/);
  assert.notEqual(a, b);
  assert.equal(isPlausibleToken(a), true);
  assert.equal(isPlausibleToken("court"), false);
  assert.equal(isPlausibleToken("x".repeat(33) + "!"), false);
  assert.equal(isPlausibleToken(null), false);
  assert.equal(tokenMatches(a, a), true);
  assert.equal(tokenMatches(a, b), false);
  assert.equal(tokenMatches(null, a), false);
  assert.equal(tokenMatches(a, null), false);
  assert.equal(tokenMatches(a, a.slice(0, -1)), false);
});

test("masquage du nom : seule l'initiale subsiste", () => {
  assert.equal(maskName("Ahmed Ben Ali"), "A***");
  assert.equal(maskName("  "), "***");
});

test("version du mot de passe : change avec le hash, stable sinon", () => {
  const h1 = hashPassword("premier-mot-de-passe-12");
  const h2 = hashPassword("second-mot-de-passe-34");
  assert.equal(passwordVersion(h1), passwordVersion(h1));
  assert.notEqual(passwordVersion(h1), passwordVersion(h2));
  assert.match(passwordVersion(h1), /^[0-9a-f]{16}$/);
});

test("jeton de session : version du mot de passe obligatoire et conservée", async () => {
  await withEnv({ SESSION_SECRET: SECRET }, async () => {
    const t = await signSession(3, "ADMIN", "abcd1234abcd1234");
    assert.equal((await verifySession(t))?.pv, "abcd1234abcd1234");
    // charge signée mais sans `pv` (ancien format) : refusée
    const body = Buffer.from(JSON.stringify({ sid: 3, role: "ADMIN", exp: 9999999999 })).toString("base64url");
    const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const sig = Buffer.from(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body))).toString("base64url");
    assert.equal(await verifySession(`${body}.${sig}`), null);
  });
});
