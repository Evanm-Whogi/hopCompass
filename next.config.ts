import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async redirects() {
    return [
      // One canonical host: www.<domain> answers with a permanent redirect to the bare domain. shortcut: assumes https in production.
      { source: "/:path*", has: [{ type: "host", value: "www\\.(?<host>.+)" }], destination: "https://:host/:path*", permanent: true },
      // The /browse overview was split into /countries, /networks and /sponsors.
      { source: "/browse", destination: "/countries", permanent: true },
      // Speedtest server pages moved under /speedtest when the site grew beyond speedtest.
      { source: "/explore/:slug", destination: "/speedtest/:slug", permanent: true },
    ];
  },
  // Deprecated speedtest API paths stay served in place (not redirected), so existing clients and embedded badges keep working.
  async rewrites() {
    return [
      { source: "/api/servers", destination: "/api/speedtest/servers" },
      { source: "/api/servers/:id", destination: "/api/speedtest/servers/:id" },
      { source: "/api/badge/:id", destination: "/api/speedtest/badge/:id" },
    ];
  },
};

export default nextConfig;
