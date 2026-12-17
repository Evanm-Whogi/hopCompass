import type { Metadata } from "next";
import { DM_Sans, DM_Mono } from "next/font/google";
import { cookies } from "next/headers";
import { Suspense } from "react";
import Script from "next/script";
import "@/styles/globals.css";
import Navbar from "@/components/layout/Navbar";
import Footer from "@/components/layout/Footer";
import NavProgress from "@/components/NavProgress";
import { SITE_NAME } from "@/lib/site";
import { requireEnv } from "@/lib/env";

const sans = DM_Sans({ subsets: ["latin"], variable: "--font-dm-sans" });
const mono = DM_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--font-dm-mono" });

// A function, not a constant, so SITE_URL is read at request time rather than at build.
export async function generateMetadata(): Promise<Metadata> {
  return {
    metadataBase: new URL(requireEnv("SITE_URL")),
    // Pages set a short title; the template adds the site name.
    title: { default: `${SITE_NAME} – Global Speedtest & Network Test Map`, template: `%s – ${SITE_NAME}` },
    description: "Explore thousands of global Speedtest servers, iperf3 endpoints, and RIPE Atlas probes. Check server health, discover test locations, and trace routes worldwide.",
    // Google ignores this tag; other engines may not.
    keywords: [
      "speedtest server map",
      "global speedtest servers",
      "Ookla Speedtest servers",
      "network test server map",
      "network testing endpoints",
      "global network testing",
      "iperf3 servers",
      "public iperf3 servers",
      "iperf3 server list",
      "public speedtest servers",
      "network endpoint monitoring",
      "server availability checker",
      "online traceroute",
      "global traceroute",
      "traceroute from multiple locations",
      "network route tracing",
      "RIPE Atlas probes",
      "RIPE Atlas map",
      "network measurement probes",
      "distributed network monitoring",
    ],
    applicationName: SITE_NAME,
    // Next fills og:title/description from each page's own title and description; og:image comes from app/opengraph-image.png.
    openGraph: { siteName: SITE_NAME, type: "website", locale: "en_US" },
    twitter: { card: "summary_large_image" },
  };
}

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const theme = (await cookies()).get("theme")?.value === "light" ? "light" : "dark";

  return (
    <html lang="en" data-theme={theme} className={`${sans.variable} ${mono.variable}`}>
      <body className="bg-background text-primary min-h-screen flex flex-col">
        <Suspense>
          <NavProgress />
        </Suspense>
        <Navbar initialTheme={theme} />
        <main className="flex-1">{children}</main>
        <Footer />
        <Script src="https://tracking.chit.sh/api/script.js?siteId=ed3a4c0f3ed5" strategy="afterInteractive" />
      </body>
    </html>
  );
}
