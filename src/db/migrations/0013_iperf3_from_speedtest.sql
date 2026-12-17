-- Every speedtest host that answered the iperf3 handshake becomes its own iperf3 server (copied values, no link back).
-- Health starts unknown: the iperf3 monitor judges it on its own checks.
INSERT INTO "iperf3_servers" ("host", "port_min", "port_max", "source", "provider", "country_code", "country", "city", "latitude", "longitude", "ipv4_address", "ipv6_address", "asn", "asn_name")
SELECT DISTINCT ON (split_part("host", ':', 1)) split_part("host", ':', 1), 5201, 5201, 'speedtest_scan', "sponsor", "country_code", "country", "city", "latitude", "longitude", "ipv4_address", "ipv6_address", "asn", "asn_name"
FROM "speedtest_servers" WHERE "iperf3" AND "host" IS NOT NULL
ORDER BY split_part("host", ':', 1), "id"
ON CONFLICT DO NOTHING;--> statement-breakpoint
-- iperf3 notes move from the speedtest ledger to the iperf3 one; notes for hosts that no longer run iperf3 are dropped.
INSERT INTO "iperf3_events" ("server_id", "occurred_at", "health", "note")
SELECT i."id", e."occurred_at", CASE WHEN e."note" LIKE '%started%' THEN 'online' ELSE 'offline' END, e."note"
FROM "speedtest_events" e
JOIN "speedtest_servers" s ON s."id" = e."server_id"
JOIN "iperf3_servers" i ON i."host" = split_part(s."host", ':', 1) AND i."port_min" = 5201
WHERE e."note" LIKE 'iperf3 server %';--> statement-breakpoint
DELETE FROM "speedtest_events" WHERE "note" LIKE 'iperf3 server %';
