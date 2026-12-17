"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { AttributionControl, Layer, Map, Marker, NavigationControl, Source, type LayerProps, type MapLayerMouseEvent, type MapRef } from "@vis.gl/react-maplibre";
import type { FilterSpecification, GeoJSONSource, Map as MaplibreMap } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { boundsOf, healthText, locationKey, placeLabel, serverHref, serverKey, serviceLabel, serviceRing, toCityFeatures, type MapServer } from "@/lib/discover";
import HealthIcon from "@/components/HealthIcon";
import { useLoadingBar } from "@/components/NavProgress";

export type MapStyles = { light: string; dark: string };
type Hover = { key: string; x: number; y: number; flip: boolean };

// maplibre derives its worker path at runtime, which bundlers can't follow; this lets the bundler emit the file.
export const workerUrl = new URL("maplibre-gl/dist/maplibre-gl-worker.mjs", import.meta.url).href;
const healthColor = { online: "#22c55e", degraded: "#eab308", offline: "#ef4444", partial: "#f97316", unknown: "#9C9C9E" };

const isCity: FilterSpecification = ["!", ["has", "point_count"]];

const clusterLayer = (accent: string): LayerProps => ({
  id: "clusters",
  type: "circle",
  filter: ["has", "point_count"],
  paint: {
    "circle-color": accent,
    "circle-opacity": 0.85,
    "circle-stroke-color": "#ffffff",
    "circle-stroke-width": 1.5,
    "circle-radius": ["interpolate", ["linear"], ["get", "servers"], 2, 14, 100, 22, 1000, 32],
  },
});

const clusterCountLayer: LayerProps = {
  id: "cluster-count",
  type: "symbol",
  filter: ["has", "point_count"],
  layout: { "text-field": ["get", "servers"], "text-size": 12, "text-font": ["Noto Sans Bold"] },
  paint: { "text-color": "#ffffff" },
};

const cityLayer: LayerProps = {
  id: "city",
  type: "circle",
  filter: isCity,
  paint: {
    "circle-color": ["match", ["get", "health"], "online", healthColor.online, "degraded", healthColor.degraded, "offline", healthColor.offline, "partial", healthColor.partial, healthColor.unknown],
    "circle-radius": ["interpolate", ["linear"], ["get", "count"], 1, 6, 20, 12],
    "circle-stroke-width": 2.5,
    "circle-stroke-color": ["match", ["get", "service"], "iperf3", serviceRing.iperf3, "probe", serviceRing.probe, serviceRing.speedtest],
  },
};

// A glyph inside degraded, partly offline and offline dots, so map health doesn't rely on color alone.
const cityGlyphLayer: LayerProps = {
  id: "city-glyph",
  type: "symbol",
  filter: ["all", isCity, ["match", ["get", "health"], ["degraded", "offline", "partial"], true, false]],
  layout: { "text-field": ["match", ["get", "health"], "degraded", "!", "×"], "text-font": ["Noto Sans Bold"], "text-size": 11, "text-allow-overlap": true, "text-ignore-placement": true },
  paint: { "text-color": ["match", ["get", "health"], "degraded", "#18181b", "#ffffff"] },
};

// Labels only exist on unclustered city dots; maplibre's collision detection hides overlapping ones.
const cityLabelLayer = (light: boolean): LayerProps => ({
  id: "city-label",
  type: "symbol",
  filter: isCity,
  layout: { "text-field": ["get", "city"], "text-font": ["Noto Sans Regular"], "text-size": 12, "text-anchor": "top", "text-offset": [0, 1] },
  paint: { "text-color": light ? "#18181b" : "#ffffff", "text-halo-color": light ? "#ffffff" : "#000000", "text-halo-width": 1.2 },
});

function subscribeTheme(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => observer.disconnect();
}

export const useLightTheme = () =>
  useSyncExternalStore(
    subscribeTheme,
    () => document.documentElement.dataset.theme === "light",
    () => false,
  );
const themeColor = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const useAccent = () =>
  useSyncExternalStore(
    subscribeTheme,
    () => themeColor("--accent"),
    () => "#7559CE",
  );

// Tint the stock dark basemap (layer ids from openfreemap's "dark" style) with the site's palette; no-op on other styles.
// The basemap styles name icons (e.g. "circle-11") their sprite lacks; a transparent pixel silences the warning.
export function blankMissingIcons(map: MaplibreMap) {
  map.setMissingStyleImageResolver((id) => {
    if (!map.hasImage(id)) map.addImage(id, { width: 1, height: 1, data: new Uint8Array(4) });
  });
}

export function tintDarkBasemap(map: MaplibreMap) {
  if (document.documentElement.dataset.theme === "light") return;
  const paint: [string, "background-color" | "fill-color" | "line-color", string][] = [
    ["background", "background-color", "--background"],
    ["landcover_ice_shelf", "fill-color", "--background"],
    ["water", "fill-color", "--foreground"],
    ["waterway", "line-color", "--foreground"],
    ["boundary_state", "line-color", "--borders"],
    ["boundary_country_z0-4", "line-color", "--borders"],
    ["boundary_country_z5-", "line-color", "--borders"],
  ];
  for (const [layer, property, color] of paint) if (map.getLayer(layer)) map.setPaintProperty(layer, property, themeColor(color));
}

export default function DiscoverMap({
  servers,
  styles,
  fitToResults,
  focus,
  onSelectCity,
}: {
  servers: MapServer[];
  styles: MapStyles;
  fitToResults: boolean;
  focus?: { lat: number; lng: number } | null;
  onSelectCity: (city: { key: string; label: string }) => void;
}) {
  const map = useRef<MapRef>(null);
  const light = useLightTheme();
  const accent = useAccent();
  const [hover, setHover] = useState<Hover | null>(null);
  const card = useRef<HTMLDivElement>(null);
  const [cursor, setCursor] = useState("");
  const [loaded, setLoaded] = useState(false);
  useLoadingBar(!loaded);
  const cities = useMemo(() => toCityFeatures(servers), [servers]);
  const hoveredServers = useMemo(() => (hover ? servers.filter((server) => locationKey(server) === hover.key) : []), [servers, hover]);

  useEffect(() => {
    const bounds = boundsOf(cities);
    if (fitToResults && bounds) map.current?.fitBounds(bounds, { padding: 80, maxZoom: 9, duration: 600 });
  }, [cities, fitToResults]);

  useEffect(() => {
    if (focus) map.current?.flyTo({ center: [focus.lng, focus.lat], zoom: 5, duration: 800 });
  }, [focus]);

  const onClick = async (event: MapLayerMouseEvent) => {
    const feature = event.features?.[0];
    if (!feature) return;
    const point = feature.geometry as GeoJSON.Point;
    if (feature.layer.id === "clusters") {
      const zoom = await map.current?.getSource<GeoJSONSource>("cities")?.getClusterExpansionZoom(feature.properties.cluster_id);
      map.current?.easeTo({ center: point.coordinates as [number, number], zoom });
    } else {
      onSelectCity({ key: feature.properties.key, label: placeLabel(feature.properties as { city: string; country: string }) });
    }
  };

  const onMouseMove = (event: MapLayerMouseEvent) => {
    const feature = event.features?.[0];
    setCursor(feature ? "pointer" : "");
    if (feature?.layer.id !== "city" || !map.current) return setHover(null);
    const key = feature.properties.key as string;
    // Anchor the card to the dot, not the cursor, and flip it left near the right edge.
    const { x, y } = map.current.project((feature.geometry as GeoJSON.Point).coordinates as [number, number]);
    setHover((current) => (current?.key === key ? current : { key, x, y, flip: x > map.current!.getContainer().clientWidth - 300 }));
  };

  return (
    <Map
      ref={(ref) => {
        map.current = ref;
        if (ref) blankMissingIcons(ref.getMap());
      }}
      mapStyle={light ? styles.light : styles.dark}
      workerUrl={workerUrl}
      initialViewState={{ longitude: 10, latitude: 25, zoom: 1.5 }}
      interactiveLayerIds={["clusters", "city"]}
      cursor={cursor}
      attributionControl={false}
      onLoad={({ target }) => {
        setLoaded(true);
        tintDarkBasemap(target);
        target.on("style.load", () => tintDarkBasemap(target));
      }}
      onClick={onClick}
      onMouseMove={onMouseMove}
      onMouseLeave={(event) => {
        setCursor("");
        if (!card.current?.contains(event.originalEvent.relatedTarget as Node)) setHover(null);
      }}
      onMoveStart={() => setHover(null)}
    >
      <NavigationControl position="top-right" />
      {/* Top-left keeps the required map credits clear of the stat cards along the bottom. */}
      <AttributionControl position="top-left" compact />
      <Source id="cities" type="geojson" data={cities} cluster clusterRadius={40} clusterMaxZoom={9} clusterProperties={{ servers: ["+", ["get", "count"]] }}>
        <Layer {...clusterLayer(accent)} />
        <Layer {...clusterCountLayer} />
        <Layer {...cityLayer} />
        <Layer {...cityGlyphLayer} />
        <Layer {...cityLabelLayer(light)} />
      </Source>
      {focus && (
        <Marker longitude={focus.lng} latitude={focus.lat}>
          <span role="img" aria-label="Your location" className="block size-3.5 rounded-full border-2 border-white bg-accent shadow ring-4 ring-accent/30" />
        </Marker>
      )}
      {hover && hoveredServers.length > 0 && (
        <HoverCard
          ref={card}
          hover={hover}
          servers={hoveredServers}
          onLeave={() => setHover(null)}
          onSelectCity={() => {
            onSelectCity({ key: hover.key, label: placeLabel(hoveredServers[0]) });
            setHover(null);
          }}
        />
      )}
    </Map>
  );
}

// Interactive: the card sits outside maplibre's canvas, so moving or clicking on it doesn't reach the map.
function HoverCard({ ref, hover, servers, onLeave, onSelectCity }: { ref: React.Ref<HTMLDivElement>; hover: Hover; servers: MapServer[]; onLeave: () => void; onSelectCity: () => void }) {
  return (
    // Transparent padding bridges the gap from the dot so the pointer can reach the card; it overlaps the dot, so clicks on it still select the city.
    <div
      ref={ref}
      onMouseLeave={onLeave}
      onClick={(event) => event.target === event.currentTarget && onSelectCity()}
      style={{ left: hover.x, top: hover.y }}
      className={`absolute z-20 cursor-pointer -translate-y-1/2 ${hover.flip ? "-translate-x-full pr-4" : "pl-4"}`}
    >
      <div className="w-72 cursor-default rounded-lg border border-borders bg-foreground/95 p-3 text-sm text-primary shadow-xl backdrop-blur">
        <p className="font-semibold">{servers[0].city || servers[0].country}</p>
        <p className="text-xs text-muted">
          {servers[0].country} · {servers.length} {servers.length === 1 ? "server" : "servers"}
        </p>
        <ul className="mt-2 space-y-1 border-t border-borders pt-2">
          {servers.slice(0, 3).map((server) => (
            <li key={serverKey(server)} className="relative -mx-1.5 rounded px-1.5 py-1 hover:bg-background/50">
              <div className="flex items-baseline justify-between gap-2">
                <Link href={serverHref(server)} className="truncate font-medium after:absolute after:inset-0 hover:underline">
                  {server.sponsor}
                </Link>
                <span className="shrink-0 font-mono text-xs text-muted">#{server.id}</span>
              </div>
              <div className="flex items-center gap-1.5 text-xs">
                <HealthIcon health={server.health} className="size-3" />
                <span className={`capitalize ${server.health ? healthText[server.health] : "text-muted"}`}>{server.health ?? "Not checked"}</span>
                <span className="text-muted">· {serviceLabel[server.service]}</span>
                {server.ipv4 && <span className="text-muted">· IPv4</span>}
                {server.ipv6 && <span className="text-muted">· IPv6</span>}
              </div>
              {server.host && <p className="truncate font-mono text-xs text-muted">{server.host}</p>}
            </li>
          ))}
        </ul>
        <button type="button" onClick={onSelectCity} className="mt-2 text-xs text-muted hover:text-primary hover:underline">
          {servers.length > 3 ? `+${servers.length - 3} more · ` : ""}List {servers.length === 1 ? "it" : "all"} in sidebar
        </button>
      </div>
    </div>
  );
}
