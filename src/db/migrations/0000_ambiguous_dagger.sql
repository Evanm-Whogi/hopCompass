CREATE TABLE "server_activity" (
	"id" serial PRIMARY KEY NOT NULL,
	"server_id" integer NOT NULL,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	"health" text,
	"note" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "server_page_views" (
	"server_id" integer PRIMARY KEY NOT NULL,
	"last_viewed_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "servers" (
	"id" integer PRIMARY KEY NOT NULL,
	"city" text NOT NULL,
	"country_code" text NOT NULL,
	"country" text NOT NULL,
	"sponsor" text NOT NULL,
	"source_path" text NOT NULL,
	"host" text,
	"latitude" double precision,
	"longitude" double precision,
	"ipv4" boolean,
	"ipv6" boolean,
	"health" text,
	"uptime_30d" double precision,
	"reviewed" boolean DEFAULT false NOT NULL,
	"first_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_imported_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_checked_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "server_activity" ADD CONSTRAINT "server_activity_server_id_servers_id_fk" FOREIGN KEY ("server_id") REFERENCES "public"."servers"("id") ON DELETE no action ON UPDATE no action;
