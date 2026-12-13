-- Avance de 20 % et solde à la livraison : transactions de paiement, journal des notifications, remboursements.
-- Migration ADDITIVE : aucune suppression, aucune modification de donnée existante. Rejouable.
-- NE PAS APPLIQUER EN PRODUCTION sans GO explicite.

-- Nouveau statut de commande : en attente d'avance
ALTER TYPE "order_status" ADD VALUE IF NOT EXISTS 'AWAITING_ADVANCE';

DO $$ BEGIN
  CREATE TYPE "payment_tx_kind" AS ENUM ('ADVANCE', 'BALANCE');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "payment_tx_status" AS ENUM ('pending', 'processing', 'paid', 'failed', 'cancelled', 'partially_refunded', 'refunded');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "refund_status" AS ENUM ('pending', 'succeeded', 'failed');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Colonnes de commande (valeurs par défaut = comportement historique inchangé)
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "payment_model" text NOT NULL DEFAULT 'COD';
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "advance_required" numeric(10,3) NOT NULL DEFAULT 0;
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "advance_deadline_at" timestamp;
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "needs_payment_review" boolean NOT NULL DEFAULT false;
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "payment_review_reason" text;
DO $$ BEGIN
  ALTER TABLE "orders" ADD CONSTRAINT "orders_payment_model_check" CHECK ("payment_model" IN ('COD', 'ADVANCE_20'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "payment_transactions" (
  "id" serial PRIMARY KEY NOT NULL,
  "order_id" integer NOT NULL REFERENCES "orders"("id") ON DELETE RESTRICT,
  "kind" "payment_tx_kind" NOT NULL,
  "provider_code" text NOT NULL,
  "status" "payment_tx_status" NOT NULL DEFAULT 'pending',
  "amount_millimes" integer NOT NULL,
  "currency" text NOT NULL DEFAULT 'TND',
  "refunded_millimes" integer NOT NULL DEFAULT 0,
  "idempotency_key" text NOT NULL,
  "provider_reference" text,
  "collected_by" integer REFERENCES "staff"("id"),
  "paid_at" timestamp,
  "created_at" timestamp NOT NULL DEFAULT now(),
  "updated_at" timestamp NOT NULL DEFAULT now(),
  CONSTRAINT "payment_tx_amount_positive" CHECK ("amount_millimes" > 0),
  CONSTRAINT "payment_tx_currency_tnd" CHECK ("currency" = 'TND'),
  CONSTRAINT "payment_tx_refund_bounds" CHECK ("refunded_millimes" >= 0 AND "refunded_millimes" <= "amount_millimes")
);
CREATE INDEX IF NOT EXISTS "payment_tx_order_idx" ON "payment_transactions" ("order_id");
CREATE INDEX IF NOT EXISTS "payment_tx_status_idx" ON "payment_transactions" ("status");
-- Idempotence : une clé ne crée jamais deux transactions
CREATE UNIQUE INDEX IF NOT EXISTS "payment_tx_idempotency_unique" ON "payment_transactions" ("idempotency_key");
-- Une référence prestataire n'appartient qu'à une transaction
CREATE UNIQUE INDEX IF NOT EXISTS "payment_tx_provider_ref_unique" ON "payment_transactions" ("provider_code", "provider_reference") WHERE "provider_reference" IS NOT NULL;
-- Protection contre les doubles paiements :
--  1. une seule tentative d'avance EN COURS (pending/processing) par commande ;
--  2. le service refuse toute nouvelle tentative si une avance est déjà payée ;
--  3. si un prestataire encaisse quand même deux fois (notification tardive, double clic), les deux
--     transactions sont enregistrées (l'argent existe) et la commande est signalée pour remboursement.
CREATE UNIQUE INDEX IF NOT EXISTS "payment_tx_one_inflight_advance" ON "payment_transactions" ("order_id")
  WHERE "kind" = 'ADVANCE' AND "status" IN ('pending', 'processing');
-- Un seul encaissement du solde par commande
CREATE UNIQUE INDEX IF NOT EXISTS "payment_tx_one_balance" ON "payment_transactions" ("order_id")
  WHERE "kind" = 'BALANCE' AND "status" IN ('paid', 'partially_refunded');

CREATE TABLE IF NOT EXISTS "payment_events" (
  "id" serial PRIMARY KEY NOT NULL,
  "provider_code" text NOT NULL,
  "provider_event_id" text NOT NULL,
  "transaction_id" integer REFERENCES "payment_transactions"("id"),
  "event_type" text NOT NULL,
  "signature_valid" boolean NOT NULL,
  "amount_millimes" integer,
  "currency" text,
  "outcome" text NOT NULL,
  "payload_hash" text NOT NULL,
  "created_at" timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "payment_events_tx_idx" ON "payment_events" ("transaction_id");
-- Idempotence des notifications : un événement prestataire n'est traité qu'une fois
CREATE UNIQUE INDEX IF NOT EXISTS "payment_events_provider_event_unique" ON "payment_events" ("provider_code", "provider_event_id");

CREATE TABLE IF NOT EXISTS "refunds" (
  "id" serial PRIMARY KEY NOT NULL,
  "transaction_id" integer NOT NULL REFERENCES "payment_transactions"("id"),
  "order_id" integer NOT NULL REFERENCES "orders"("id"),
  "amount_millimes" integer NOT NULL,
  "reason" text NOT NULL,
  "status" "refund_status" NOT NULL DEFAULT 'pending',
  "idempotency_key" text NOT NULL,
  "provider_refund_reference" text,
  "requested_by" integer REFERENCES "staff"("id"),
  "created_at" timestamp NOT NULL DEFAULT now(),
  "updated_at" timestamp NOT NULL DEFAULT now(),
  CONSTRAINT "refunds_amount_positive" CHECK ("amount_millimes" > 0)
);
CREATE INDEX IF NOT EXISTS "refunds_tx_idx" ON "refunds" ("transaction_id");
CREATE UNIQUE INDEX IF NOT EXISTS "refunds_idempotency_unique" ON "refunds" ("idempotency_key");
