/**
 * Tests HTTP de sécurité — exécution : npm run test:security:http
 * Prérequis : `npm run build` fait, puis le serveur démarré sans base de données :
 *   SESSION_SECRET=<32+ caractères aléatoires> PORT=3100 npm run start
 * Variables : BASE_URL (défaut http://localhost:3100) et le MÊME SESSION_SECRET pour signer des jetons de test.
 * Ces tests ne touchent à aucune base de données : ils vérifient les refus qui surviennent avant tout accès DB.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { signSession } from "../src/lib/auth-token";

const BASE = process.env.BASE_URL ?? "http://localhost:3100";
const SECRET = process.env.SESSION_SECRET ?? "";
const PORT_OK = SECRET.length >= 32;

function req(path: string, init: RequestInit & { cookie?: string } = {}) {
  const headers = new Headers(init.headers);
  if (init.cookie) headers.set("cookie", init.cookie);
  return fetch(BASE + path, { ...init, headers, redirect: "manual" });
}

function isLoginRedirect(res: Response) {
  return [302, 303, 307, 308].includes(res.status) && (res.headers.get("location") ?? "").includes("/admin/login");
}

test("prérequis : SESSION_SECRET fourni pour signer les jetons de test", () => {
  assert.ok(PORT_OK, "Définir SESSION_SECRET (32+ caractères), identique à celui du serveur");
});

test("/admin/orders sans cookie → redirection login", async () => {
  assert.ok(isLoginRedirect(await req("/admin/orders")));
});

test("anciens cookies falsifiables staffId/staffRole=ADMIN → redirection login", async () => {
  const res = await req("/admin/dashboard", { cookie: "staffId=1; staffRole=ADMIN" });
  assert.ok(isLoginRedirect(res));
});

test("jeton avec rôle ADMIN mais signature invalide → redirection login", async () => {
  const body = Buffer.from(JSON.stringify({ sid: 1, role: "ADMIN", exp: 9999999999 })).toString("base64url");
  // signature de la bonne longueur (43 caractères base64url pour HMAC-SHA256) mais fausse
  const res = await req("/admin/dashboard", { cookie: `e2b_session=${body}.${"A".repeat(43)}` });
  assert.ok(isLoginRedirect(res));
});

test("jeton valide LIVREUR sur /admin/dashboard (ADMIN seulement) → redirigé vers /admin/tournee", async () => {
  const t = await signSession(5, "LIVREUR", "pv");
  const res = await req("/admin/dashboard", { cookie: `e2b_session=${t}` });
  assert.ok([302, 303, 307, 308].includes(res.status));
  assert.ok((res.headers.get("location") ?? "").includes("/admin/tournee"));
});

test("jeton valide AGENT sur /admin/staff (ADMIN seulement) → redirigé vers /admin/orders", async () => {
  const t = await signSession(6, "AGENT", "pv");
  const res = await req("/admin/staff", { cookie: `e2b_session=${t}` });
  assert.ok((res.headers.get("location") ?? "").includes("/admin/orders"));
});

test("jeton valide AGENT sur /admin/products (ADMIN seulement) → redirigé", async () => {
  const t = await signSession(6, "AGENT", "pv");
  const res = await req("/admin/products", { cookie: `e2b_session=${t}` });
  assert.ok((res.headers.get("location") ?? "").includes("/admin/orders"));
});

test("POST /api/upload sans session → 401", async () => {
  const fd = new FormData();
  fd.append("file", new Blob(["x"], { type: "image/png" }), "x.png");
  const res = await req("/api/upload", { method: "POST", body: fd });
  assert.equal(res.status, 401);
});

test("POST /api/upload avec anciens cookies falsifiés → 401", async () => {
  const fd = new FormData();
  fd.append("file", new Blob(["x"], { type: "image/png" }), "x.png");
  const res = await req("/api/upload", { method: "POST", body: fd, cookie: "staffId=1; staffRole=ADMIN" });
  assert.equal(res.status, 401);
});

test("PATCH /api/orders/1/status sans session → 401", async () => {
  const res = await req("/api/orders/1/status", {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ status: "DELIVERED" }),
  });
  assert.equal(res.status, 401);
});

test("PATCH /api/orders/1/status avec anciens cookies falsifiés → 401", async () => {
  const res = await req("/api/orders/1/status", {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ status: "CANCELLED" }),
    cookie: "staffId=1; staffRole=ADMIN",
  });
  assert.equal(res.status, 401);
});

test("POST /api/admin/login sans identifiants → 400 ; ancienne méthode (staffId seul) → 400", async () => {
  const a = await req("/api/admin/login", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
  assert.equal(a.status, 400);
  const b = await req("/api/admin/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ staffId: 1 }),
  });
  assert.equal(b.status, 400);
});

test("POST /api/admin/logout efface les cookies de session", async () => {
  const res = await req("/api/admin/logout", { method: "POST" });
  const setCookie = res.headers.get("set-cookie") ?? "";
  assert.ok(setCookie.includes("e2b_session=;") || setCookie.includes("e2b_session=; "));
});
