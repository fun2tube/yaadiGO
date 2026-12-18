DROP INDEX IF EXISTS "payments_gateway_ref_unique";--> statement-breakpoint
CREATE UNIQUE INDEX "payments_gateway_ref_unique" ON "payments" USING btree ("reference") WHERE "payments"."reference" like 'pay\_%' or "payments"."reference" like 'rfnd\_%';
