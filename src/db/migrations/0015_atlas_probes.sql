CREATE TABLE "atlas_probe_events" (
	"id" serial PRIMARY KEY NOT NULL,
	"probe_id" integer NOT NULL,
	"occurred_at" timestamp with time zone NOT NULL,
	"health" text,
	"note" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "atlas_probes" (
	"id" integer PRIMARY KEY NOT NULL,
	"status" text NOT NULL,
	"status_since" timestamp with time zone NOT NULL,
	"health" text,
	"is_anchor" boolean DEFAULT false NOT NULL,
	"asn_v4" integer,
	"asn_v6" integer,
	"prefix_v4" text,
	"prefix_v6" text,
	"country_code" text,
	"country" text,
	"latitude" double precision,
	"longitude" double precision,
	"description" text,
	"tags" text[] DEFAULT '{}' NOT NULL,
	"first_connected_at" timestamp with time zone,
	"first_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_synced_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "atlas_probe_events" ADD CONSTRAINT "atlas_probe_events_probe_id_atlas_probes_id_fk" FOREIGN KEY ("probe_id") REFERENCES "public"."atlas_probes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "atlas_probe_events_probe_time_idx" ON "atlas_probe_events" USING btree ("probe_id","occurred_at");--> statement-breakpoint
CREATE INDEX "atlas_probes_status_idx" ON "atlas_probes" USING btree ("status");--> statement-breakpoint
CREATE INDEX "atlas_probes_country_idx" ON "atlas_probes" USING btree ("country_code");