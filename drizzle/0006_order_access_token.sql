-- Jeton d'accès public aléatoire par commande (suivi complet, facture). Migration additive.
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "access_token" text;
-- Les commandes existantes reçoivent un jeton aléatoire (2 UUID v4 concaténés, 64 caractères hexadécimaux).
UPDATE "orders"
SET "access_token" = replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')
WHERE "access_token" IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS "orders_access_token_unique" ON "orders" ("access_token");
