-- Limitation de débit des tentatives échouées (connexion, suivi). Migration additive, sans suppression.
CREATE TABLE IF NOT EXISTS "auth_attempts" (
  "id" serial PRIMARY KEY NOT NULL,
  "key" text NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "auth_attempts_key_idx" ON "auth_attempts" ("key", "created_at");
