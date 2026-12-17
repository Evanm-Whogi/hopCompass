-- Speedtest moves into its own namespace now that the site covers more than one service. Renames only: no data changes.
ALTER TABLE "servers" RENAME TO "speedtest_servers";--> statement-breakpoint
ALTER TABLE "server_checks" RENAME TO "speedtest_checks";--> statement-breakpoint
ALTER TABLE "server_activity" RENAME TO "speedtest_events";--> statement-breakpoint
ALTER TABLE "server_page_views" RENAME TO "speedtest_page_views";--> statement-breakpoint
ALTER TABLE "speedtest_servers" RENAME CONSTRAINT "servers_pkey" TO "speedtest_servers_pkey";--> statement-breakpoint
ALTER TABLE "speedtest_checks" RENAME CONSTRAINT "server_checks_pkey" TO "speedtest_checks_pkey";--> statement-breakpoint
ALTER TABLE "speedtest_events" RENAME CONSTRAINT "server_activity_pkey" TO "speedtest_events_pkey";--> statement-breakpoint
ALTER TABLE "speedtest_page_views" RENAME CONSTRAINT "server_page_views_pkey" TO "speedtest_page_views_pkey";--> statement-breakpoint
ALTER TABLE "speedtest_checks" RENAME CONSTRAINT "server_checks_server_id_servers_id_fk" TO "speedtest_checks_server_id_speedtest_servers_id_fk";--> statement-breakpoint
ALTER TABLE "speedtest_events" RENAME CONSTRAINT "server_activity_server_id_servers_id_fk" TO "speedtest_events_server_id_speedtest_servers_id_fk";--> statement-breakpoint
ALTER INDEX "server_checks_server_time_idx" RENAME TO "speedtest_checks_server_time_idx";--> statement-breakpoint
ALTER INDEX "server_activity_server_time_idx" RENAME TO "speedtest_events_server_time_idx";--> statement-breakpoint
ALTER SEQUENCE "server_checks_id_seq" RENAME TO "speedtest_checks_id_seq";--> statement-breakpoint
ALTER SEQUENCE "server_activity_id_seq" RENAME TO "speedtest_events_id_seq";
