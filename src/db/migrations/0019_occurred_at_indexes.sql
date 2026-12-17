CREATE INDEX "atlas_probe_events_time_idx" ON "atlas_probe_events" USING btree ("occurred_at");--> statement-breakpoint
CREATE INDEX "iperf3_events_time_idx" ON "iperf3_events" USING btree ("occurred_at");--> statement-breakpoint
CREATE INDEX "speedtest_checks_time_idx" ON "speedtest_checks" USING btree ("occurred_at");--> statement-breakpoint
CREATE INDEX "speedtest_events_time_idx" ON "speedtest_events" USING btree ("occurred_at");