<p align="center">
  <img src="public/images/Banner.png" alt="HopCompass: Discover, monitor, and explore network test endpoints worldwide." width="100%" />
</p>

<h1 align="center">HopCompass</h1>

<p align="center"><strong>Discover, monitor, and explore network test endpoints worldwide.</strong></p>

<p align="center">
  <img alt="Next.js 16" src="https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs" />
  <img alt="React 19" src="https://img.shields.io/badge/React-19-149ECA?logo=react&logoColor=white" />
  <img alt="Tailwind CSS 4" src="https://img.shields.io/badge/Tailwind-4-38BDF8?logo=tailwindcss&logoColor=white" />
  <img alt="PostgreSQL" src="https://img.shields.io/badge/PostgreSQL-Drizzle-4169E1?logo=postgresql&logoColor=white" />
</p>

HopCompass brings the world's network testing infrastructure together in one place. Explore thousands of Ookla Speedtest servers, iperf3 endpoints, and RIPE Atlas probes on an interactive global map. Check endpoint availability, monitor server health, and trace network routes to any host from probes around the world.

## Features

- **Global speedtest server map.** Every Ookla Speedtest server, imported weekly, placed on an interactive map and searchable by country, city, sponsor and network (ASN).
- **Public iperf3 server list.** Servers from [iperf3serverlist.net](https://iperf3serverlist.net) plus speedtest hosts found answering iperf3 on port 5201, with their ports and ready-to-run `iperf3` commands.
- **RIPE Atlas probes and anchors.** Every public probe with its connection status, network and 30-day history.
- **Health monitoring.** Servers are checked around the clock. You get online, degraded and offline status, 30-day uptime bars, a status-change feed (Atom), and embeddable status badges.
- **Online traceroute and MTR.** Trace the route to any public host from RIPE Atlas probes in a region, country, network or a single probe. Choose ICMP, UDP or TCP, over IPv4 or IPv6. Results show an MTR-style hop table with latency and packet loss, and the path drawn on a map.
- **Browse and compare.** Directories by country, network and sponsor, insights across services, and a watchlist that compares servers side by side.
- **Public API.** A read-only JSON API, CSV exports and badges, documented at `/api-docs`.

> Latency figures are TCP connect times measured from the HopCompass server after DNS resolution. They are not ICMP ping or a bandwidth test. Locations are city-level approximations, not exact server addresses.

## How it works

There is no cron and there are no in-app timers. A small scheduler process (`npm run scheduler`) makes authenticated `POST` requests to the app's internal endpoints:

| Job | When | What it does |
| --- | --- | --- |
| Speedtest sync | Mondays 03:00 UTC (and on startup if that week's import was missed) | Imports the [server finder feed](https://linuxspeedtest.com/finder.json), fills hosts from the listing pages, geocodes cities with [GeoNames cities500](https://download.geonames.org/export/dump/readme.txt), then checks new hosts right away |
| Speedtest monitor | Every minute | TCP-connects to the 100 least recently checked hosts and records status, IPv4/IPv6 reachability and uptime |
| iperf3 scan | After each speedtest sync | Handshakes port 5201 on every online speedtest host |
| iperf3 sync | Daily | Imports the iperf3serverlist.net export and retires servers that drop off it |
| iperf3 monitor | Every minute | Runs an iperf3 handshake against up to 50 servers that haven't been checked for 15 minutes |
| Atlas sync | Hourly | Walks every public RIPE Atlas probe and records status changes |

Sync and monitoring run on independent timers, so a slow import never blocks health checks. A failed listing page or geocoding lookup keeps the previously stored values. Run only one scheduler per deployment.

Traceroutes are one-off RIPE Atlas measurements. They are protected by an SSRF guard (only public targets), deduplication, a daily credit cap and an hourly limit per requester. Requester IPs are stored only as salted hashes.

## Getting started

Requirements: Node.js, npm and Docker.

```bash
cp .env.example .env        # every variable is required; see the comments in the file
npm install
docker compose up -d db     # PostgreSQL
npm run db:migrate          # create the tables
```

Then run the app and the scheduler in two terminals:

```bash
npm run dev
npm run scheduler
```

Open [http://localhost:3000](http://localhost:3000). The first speedtest import starts automatically. To trigger a job by hand, export `INTERNAL_API_KEY` in your shell and call the internal endpoint:

```bash
curl -X POST http://localhost:3000/api/internal/speedtest/sync -H "Authorization: Bearer $INTERNAL_API_KEY"
curl -X POST "http://localhost:3000/api/internal/speedtest/monitor?all=true" -H "Authorization: Bearer $INTERNAL_API_KEY"
```

`?all=true` checks every host in one request. A full pass takes several minutes.

### Configuration

All settings live in `.env`. `docker-compose.yml` hardcodes nothing, and the app throws an error naming any variable it needs but can't find. The main ones:

- `SITE_URL`: the public origin (https, no `www`, no trailing slash). Canonical URLs, sitemaps, robots.txt and share images are built from it, and `www.` requests redirect to it.
- `INTERNAL_API_KEY`: the bearer token the scheduler uses for internal jobs.
- `ATLAS_API_KEY` and `ATLAS_DAILY_CREDIT_CAP`: a RIPE Atlas key with only the "create measurements" permission, and the site-wide daily credit budget for visitor traceroutes.
- `REQUESTER_HASH_SALT`: salts the hashes of traceroute requesters' IPs and cookies.
- `MAP_STYLE_LIGHT_URL` and `MAP_STYLE_DARK_URL`: MapLibre style JSON (OpenFreeMap by default), read at request time, so changing the basemap needs no rebuild.

## Deployment

```bash
docker compose up -d --build
```

This builds one image and runs it three ways: `migrate` applies pending migrations and exits, then `nextjs` (the app) and `scheduler` start.

Before going live:

- Set `SITE_URL` to the public origin and point both the bare domain and `www` at the server.
- Replace `INTERNAL_API_KEY` and `REQUESTER_HASH_SALT` with real secrets, and set `ATLAS_API_KEY`.
- Put exactly one reverse proxy (with TLS) in front of the app port. The API rate limiter trusts the last `X-Forwarded-For` entry.
- Submit `/robots.txt` to Google Search Console and Bing Webmaster Tools. It lists the three sitemaps.

## Development

```bash
npm run typecheck
npx eslint .
npm run build
npm run db:generate # after editing src/db/schema.ts
```

Built with Next.js 16, React 19, Tailwind CSS 4, MapLibre and Drizzle ORM on PostgreSQL.

## Data sources and credits

- Speedtest server list: [linuxspeedtest.com](https://linuxspeedtest.com) server finder
- iperf3 servers: [iperf3serverlist.net](https://iperf3serverlist.net)
- Probes and traceroutes: [RIPE Atlas](https://atlas.ripe.net) by the RIPE NCC, with hop locations from RIPE IPmap and network data from RIPEstat
- City coordinates: [GeoNames](https://www.geonames.org) (CC BY 4.0)
- Network details: [PeeringDB](https://www.peeringdb.com) and Team Cymru
- Map tiles: [OpenFreeMap](https://openfreemap.org) and © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors

## Disclaimer

HopCompass is an independent project. It is not affiliated with, endorsed by or sponsored by Ookla, LLC or the RIPE NCC. Ookla and Speedtest are trademarks of Ookla, LLC, and RIPE Atlas is a trademark of the RIPE NCC.
