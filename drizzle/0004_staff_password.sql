-- Authentification staff : mot de passe haché (scrypt). Migration additive, sans suppression.
ALTER TABLE "staff" ADD COLUMN IF NOT EXISTS "password_hash" text;
