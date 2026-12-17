CREATE TABLE "recent_searches" (
	"query" text PRIMARY KEY NOT NULL,
	"last_searched_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "servers" ADD COLUMN "ipv4_address" text;--> statement-breakpoint
ALTER TABLE "servers" ADD COLUMN "ipv6_address" text;--> statement-breakpoint
CREATE INDEX "recent_searches_time_idx" ON "recent_searches" USING btree ("last_searched_at");