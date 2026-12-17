CREATE TABLE "iperf3_checks" (
	"id" serial PRIMARY KEY NOT NULL,
	"server_id" integer NOT NULL,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	"state" text NOT NULL,
	"port" integer NOT NULL,
	"latency_ms" integer
);
--> statement-breakpoint
CREATE TABLE "iperf3_events" (
	"id" serial PRIMARY KEY NOT NULL,
	"server_id" integer NOT NULL,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	"health" text,
	"note" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "iperf3_servers" (
	"id" serial PRIMARY KEY NOT NULL,
	"host" text NOT NULL,
	"port_min" integer DEFAULT 5201 NOT NULL,
	"port_max" integer DEFAULT 5201 NOT NULL,
	"source" text NOT NULL,
	"options" text,
	"capacity" text,
	"provider" text,
	"country_code" text,
	"country" text,
	"city" text,
	"latitude" double precision,
	"longitude" double precision,
	"ipv4_address" text,
	"ipv6_address" text,
	"asn" integer,
	"asn_name" text,
	"health" text,
	"uptime_30d" double precision,
	"first_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_in_source_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_checked_at" timestamp with time zone,
	"retired_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "iperf3_checks" ADD CONSTRAINT "iperf3_checks_server_id_iperf3_servers_id_fk" FOREIGN KEY ("server_id") REFERENCES "public"."iperf3_servers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "iperf3_events" ADD CONSTRAINT "iperf3_events_server_id_iperf3_servers_id_fk" FOREIGN KEY ("server_id") REFERENCES "public"."iperf3_servers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "iperf3_checks_server_time_idx" ON "iperf3_checks" USING btree ("server_id","occurred_at");--> statement-breakpoint
CREATE INDEX "iperf3_events_server_time_idx" ON "iperf3_events" USING btree ("server_id","occurred_at");--> statement-breakpoint
CREATE UNIQUE INDEX "iperf3_servers_host_port_idx" ON "iperf3_servers" USING btree ("host","port_min");