"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { AttributionControl, Layer, Map, NavigationControl, Popup, Source, type MapLayerMouseEvent, type MapRef } from "@vis.gl/react-maplibre";
import type { GeoJSONSource } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { blankMissingIcons, tintDarkBasemap, useLightTheme, workerUrl, type MapStyles } from "@/components/DiscoverMap";
import { alignPaths, greatCircle, segmentDurations, type PathPoint } from "@/lib/atlas/trace";

export type TracePath = { probeId: number; color: string; points: PathPoint[] };
type Leg = { line: [number, number][]; ms: number };

const PAUSE_MS = 220; // the packet rests at each hop
const GAP_MS = 900; // and at the destination before the next lap
const LOSS = "#ef4444";

function subscribeMotion(onChange: () => void) {
  const query = matchMedia("(prefers-reduced-motion: reduce)");
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

const useReducedMotion = () =>
  useSyncExternalStore(
    subscribeMotion,
    () => matchMedia("(prefers-reduced-motion: reduce)").matches,
    () => true,
  );

// Where the packet is `elapsed` ms into a lap: along a leg, or resting on a hop.
function packetAt(legs: Leg[], elapsed: number): [number, number] | null {
  let time = elapsed;
  for (const leg of legs) {
    if (time < leg.ms) {
      const position = (time / leg.ms) * (leg.line.length - 1),
        index = Math.floor(position),
        fraction = position - index;
      const [a, b] = [leg.line[index], leg.line[Math.min(index + 1, leg.line.length - 1)]];
      return [a[0] + (b[0] - a[0]) * fraction, a[1] + (b[1] - a[1]) * fraction];
    }

    time -= leg.ms;
    if (time < PAUSE_MS) return leg.line.at(-1)!;
    time -= PAUSE_MS;
  }

  return legs.at(-1)?.line.at(-1) ?? null;
}

export default function TraceMap({ paths: input, selected, styles, onSelect }: { paths: TracePath[]; selected: number | null; styles: MapStyles; onSelect: (probeId: number) => void }) {
  const paths = useMemo(() => alignPaths(input), [input]);
  const map = useRef<MapRef>(null);
  const light = useLightTheme();
  const reducedMotion = useReducedMotion();
  const [loaded, setLoaded] = useState(false);
  // Every visit the hovered probe makes to the hovered place: a path can pass one city twice (Umeå → Sundsvall → Umeå),
  // and the dots would stack with only the top one hoverable.
  const [hover, setHover] = useState<{ lng: number; lat: number; points: PathPoint[]; probeId: number } | null>(null);

  const legs = useMemo(
    () =>
      paths.map((path) => {
        const durations = segmentDurations(path.points.map((point) => point.rtt));
        return path.points.slice(1).map((point, index): Leg => ({ line: greatCircle([path.points[index].lng, path.points[index].lat], [point.lng, point.lat]), ms: durations[index] }));
      }),
    [paths],
  );

  const lines = useMemo(
    (): GeoJSON.FeatureCollection => ({
      type: "FeatureCollection",
      features: paths.map((path, index) => ({
        type: "Feature",
        properties: { color: path.color, selected: path.probeId === selected, probeId: path.probeId },
        geometry: { type: "LineString", coordinates: legs[index].flatMap((leg) => leg.line) },
      })),
    }),
    [paths, legs, selected],
  );

  const points = useMemo(
    (): GeoJSON.FeatureCollection => ({
      type: "FeatureCollection",
      features: paths.flatMap((path) =>
        path.points.map((point, index) => ({
          type: "Feature",
          properties: { color: point.loss > 0 && point.hops.length ? LOSS : path.color, source: point.hops.length === 0, selected: path.probeId === selected, probeId: path.probeId, index },
          geometry: { type: "Point", coordinates: [point.lng, point.lat] },
        })),
      ),
    }),
    [paths, selected],
  );

  // Fit the view whenever a new probe's path arrives.
  const fitKey = paths.map((path) => `${path.probeId}:${path.points.length}`).join();

  useEffect(() => {
    const all = paths.flatMap((path) => path.points);
    if (!loaded || !map.current || !all.length) return;
    const lngs = all.map((point) => point.lng),
      lats = all.map((point) => point.lat);
    map.current.fitBounds(
      [
        [Math.min(...lngs), Math.min(...lats)],
        [Math.max(...lngs), Math.max(...lats)],
      ],
      { padding: 70, maxZoom: 6, duration: 800 },
    );

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, fitKey]);

  // Packets: one per path, moved every frame straight into the map source (no React renders).
  useEffect(() => {
    const source = loaded ? (map.current?.getSource("trace-packets") as GeoJSONSource | undefined) : undefined;
    if (!source || reducedMotion || !legs.some((path) => path.length)) return;
    const laps = legs.map((path) => path.reduce((sum, leg) => sum + leg.ms + PAUSE_MS, 0) + GAP_MS);
    const start = performance.now();
    let frame = 0;
    const draw = (now: number) => {
      source.setData({
        type: "FeatureCollection",
        features: legs.flatMap((path, index) => {
          // rAF timestamps can predate `start` by a frame, so clamp: a negative time would index before the line.
          const at = path.length ? packetAt(path, Math.max(0, now - start) % laps[index]) : null;
          return at ? [{ type: "Feature", properties: { color: paths[index].color, selected: paths[index].probeId === selected }, geometry: { type: "Point", coordinates: at } }] : [];
        }),
      });

      frame = requestAnimationFrame(draw);
    };

    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      source.setData({ type: "FeatureCollection", features: [] });
    };
  }, [loaded, legs, paths, selected, reducedMotion]);

  const onMouseMove = (event: MapLayerMouseEvent) => {
    const feature = event.features?.[0];
    if (!feature) return setHover(null);
    const path = paths.find((candidate) => candidate.probeId === feature.properties.probeId);
    const point = path?.points[feature.properties.index as number];
    setHover(point && path ? { lng: point.lng, lat: point.lat, points: path.points.filter((other) => other.lng === point.lng && other.lat === point.lat), probeId: path.probeId } : null);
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
      attributionControl={false}
      interactiveLayerIds={["trace-points"]}
      cursor={hover ? "pointer" : ""}
      onLoad={({ target }) => {
        setLoaded(true);
        tintDarkBasemap(target);
        target.on("style.load", () => tintDarkBasemap(target));
      }}
      onMouseMove={onMouseMove}
      onMouseLeave={() => setHover(null)}
      onClick={(event) => {
        const id = event.features?.[0]?.properties.probeId;
        if (typeof id === "number") onSelect(id);
      }}
    >
      <NavigationControl position="top-right" />
      <AttributionControl position="top-left" compact />
      <Source id="trace-lines" type="geojson" data={lines}>
        <Layer
          id="trace-lines"
          type="line"
          layout={{ "line-cap": "round", "line-join": "round" }}
          paint={{ "line-color": ["get", "color"], "line-width": ["case", ["get", "selected"], 3, 1.5], "line-opacity": ["case", ["get", "selected"], 0.95, 0.4] }}
        />
      </Source>
      <Source id="trace-points" type="geojson" data={points}>
        <Layer
          id="trace-points"
          type="circle"
          paint={{
            "circle-color": ["case", ["get", "source"], light ? "#ffffff" : "#18181b", ["get", "color"]],
            "circle-radius": ["case", ["get", "source"], 7, ["get", "selected"], 5, 3.5],
            "circle-stroke-color": ["case", ["get", "source"], ["get", "color"], "#ffffff"],
            "circle-stroke-width": ["case", ["get", "source"], 3, 1.2],
            "circle-opacity": ["case", ["get", "selected"], 1, 0.6],
            "circle-stroke-opacity": ["case", ["get", "selected"], 1, 0.6],
          }}
        />
      </Source>
      <Source id="trace-packets" type="geojson" data={{ type: "FeatureCollection", features: [] }}>
        <Layer id="trace-packets-glow" type="circle" paint={{ "circle-color": ["get", "color"], "circle-radius": ["case", ["get", "selected"], 11, 7], "circle-opacity": 0.3, "circle-blur": 0.6 }} />
        <Layer
          id="trace-packets"
          type="circle"
          paint={{ "circle-color": "#ffffff", "circle-radius": ["case", ["get", "selected"], 4.5, 3], "circle-stroke-color": ["get", "color"], "circle-stroke-width": 2 }}
        />
      </Source>
      {hover && (
        <Popup longitude={hover.lng} latitude={hover.lat} closeButton={false} closeOnClick={false} offset={10} className="trace-popup">
          <div className="text-xs text-zinc-900">
            {hover.points.map((point) =>
              point.hops.length ? (
                <div key={point.hops[0]} className="[&+div]:mt-1.5">
                  <p className="font-semibold">{point.city ?? "Unknown city"}</p>
                  <p>
                    Hop {point.hops.join(", ")} · {point.rtt.toFixed(1)} ms
                    {point.loss > 0 && <span className="text-red-600"> · {point.loss}% loss</span>}
                  </p>
                  <p className="font-mono">{[...new Set(point.ips)].join(", ")}</p>
                </div>
              ) : (
                <div key="probe" className="[&+div]:mt-1.5">
                  <p className="font-semibold">Probe #{hover.probeId}</p>
                </div>
              ),
            )}
          </div>
        </Popup>
      )}
    </Map>
  );
}
