CREATE TABLE "atlas_measurements" (
	"id" integer PRIMARY KEY NOT NULL,
	"target" text NOT NULL,
	"target_ip" text NOT NULL,
	"af" integer NOT NULL,
	"source_type" text NOT NULL,
	"source_value" text NOT NULL,
	"requested" integer NOT NULL,
	"credits" integer NOT NULL,
	"requester_hash" text NOT NULL,
	"status" text,
	"probes_scheduled" integer,
	"results" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"requested_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE INDEX "atlas_measurements_requested_idx" ON "atlas_measurements" USING btree ("requested_at");