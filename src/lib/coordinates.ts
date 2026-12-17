import { strFromU8, unzipSync } from "fflate";
import { requireEnv } from "@/lib/env";

type City = { city: string; countryCode: string; id: number };
type Candidate = { latitude: number; longitude: number; admin1: string; population: number };

const normalize = (value: string) =>
  value
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "");
const key = (countryCode: string, city: string) => `${countryCode}|${normalize(city.split(",")[0])}`;

function matchCityCoordinates(rows: City[], text: string) {
  const wanted = new Set(rows.map((row) => key(row.countryCode, row.city)));
  const places = new Map<string, Candidate[]>();
  for (const line of text.split("\n")) {
    const fields = line.split("\t");
    if (fields.length < 15) continue;
    const [latitude, longitude] = [Number(fields[4]), Number(fields[5])];
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) continue;
    const candidate = { latitude, longitude, admin1: fields[10], population: Number(fields[14]) || 0 };
    for (const name of new Set([fields[1], fields[2]])) {
      const placeKey = key(fields[8], name);
      if (!wanted.has(placeKey)) continue;
      if (!places.has(placeKey)) places.set(placeKey, []);
      places.get(placeKey)!.push(candidate);
    }
  }

  const coordinates = new Map<number, { latitude: number; longitude: number }>();
  for (const row of rows) {
    const candidates = places.get(key(row.countryCode, row.city)) ?? [];
    const state = row.countryCode === "US" ? row.city.split(",")[1]?.trim().toUpperCase() : undefined;
    const matches = state && /^[A-Z]{2}$/.test(state) ? candidates.filter((candidate) => candidate.admin1 === state) : candidates;
    const chosen = matches.sort((a, b) => b.population - a.population)[0];
    if (chosen) coordinates.set(row.id, { latitude: chosen.latitude, longitude: chosen.longitude });
  }

  return coordinates;
}

export async function fetchCityCoordinates(rows: City[]) {
  const response = await fetch(requireEnv("GEONAMES_CITIES_URL"), { cache: "no-store", redirect: "error", signal: AbortSignal.timeout(60000) });

  if (!response.ok) throw new Error(`GeoNames returned ${response.status}`);
  const archive = new Uint8Array(await response.arrayBuffer());
  if (archive.byteLength > 20_000_000) throw new Error("GeoNames archive is too large");
  const files = unzipSync(archive, { filter: (file) => file.name === "cities500.txt" && file.originalSize < 100_000_000 });

  if (!files["cities500.txt"]) throw new Error("GeoNames city file is missing");
  return matchCityCoordinates(rows, strFromU8(files["cities500.txt"]));
}
