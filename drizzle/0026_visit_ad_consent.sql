ALTER TABLE "visits" ADD COLUMN IF NOT EXISTS "ad_consent" boolean DEFAULT false NOT NULL;
