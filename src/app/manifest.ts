import type { MetadataRoute } from "next";
import { SITE_NAME, SITE_SLOGAN } from "@/lib/site";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: SITE_NAME,
    short_name: SITE_NAME,
    description: SITE_SLOGAN,
    start_url: "/",
    display: "standalone",
    background_color: "#1d1c26",
    theme_color: "#1d1c26",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
