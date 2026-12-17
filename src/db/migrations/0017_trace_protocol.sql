ALTER TABLE "atlas_measurements" ADD COLUMN "protocol" text DEFAULT 'ICMP' NOT NULL;--> statement-breakpoint
ALTER TABLE "atlas_measurements" ADD COLUMN "port" integer;