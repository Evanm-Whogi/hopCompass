ALTER TABLE "servers" ADD COLUMN "version" text;--> statement-breakpoint
ALTER TABLE "servers" ADD COLUMN "cert_expires_at" timestamp with time zone;