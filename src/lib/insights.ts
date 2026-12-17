type Point = { lat: number; lng: number };

const DAY = 86400000;

// Start of the UTC week (Monday) containing `date`, as YYYY-MM-DD.
function weekStart(date: Date) {
  const day = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
  return new Date(day - ((date.getUTCDay() + 6) % 7) * DAY).toISOString().slice(0, 10);
}

// Added/retired counts per UTC day or week (Monday start), oldest first, ending with the period containing `now`.
export function periodCounts(added: Date[], retired: Date[], periods: number, unit: "day" | "week", now = new Date()) {
  const key = (date: Date) => (unit === "week" ? weekStart(date) : date.toISOString().slice(0, 10));
  const last = Date.parse(key(now));
  const step = unit === "week" ? 7 * DAY : DAY;
  const rows = Array.from({ length: periods }, (_, index) => ({ period: new Date(last - (periods - 1 - index) * step).toISOString().slice(0, 10), added: 0, retired: 0 }));

  const byPeriod = new Map(rows.map((row) => [row.period, row]));
  for (const date of added) {
    const row = byPeriod.get(key(date));
    if (row) row.added++;
  }

  for (const date of retired) {
    const row = byPeriod.get(key(date));
    if (row) row.retired++;
  }

  return rows;
}

export const ranges = {
  "7d": { label: "7 days", days: 7, periods: 7, unit: "day" },
  "30d": { label: "30 days", days: 30, periods: 30, unit: "day" },
  "90d": { label: "90 days", days: 90, periods: 13, unit: "week" },
  "1y": { label: "1 year", days: 365, periods: 52, unit: "week" },
} as const;
export type Range = keyof typeof ranges;
export const rangeStart = (range: Range, now = Date.now()) => new Date(now - ranges[range].days * DAY);

// Continents as GeoNames assigns them (Cyprus and Russia in Europe, Turkey and the Caucasus in Asia).
export const regions = {
  africa: {
    label: "Africa",
    codes: "DZ AO BJ BW BF BI CV CM CF TD KM CG CD CI DJ EG GQ ER SZ ET GA GM GH GN GW KE LS LR LY MG MW ML MR MU YT MA MZ NA NE NG RE RW SH ST SN SC SL SO ZA SS SD TZ TG TN UG EH ZM ZW",
  },
  asia: { label: "Asia", codes: "AF AM AZ BH BD BT BN KH CN GE HK IN ID IR IQ IL JO JP KZ KW KG LA LB MO MY MV MN MM NP KP OM PK PS PH QA SA SG KR LK SY TW TJ TH TL TR TM AE UZ VN YE" },
  europe: { label: "Europe", codes: "AX AL AD AT BY BE BA BG HR CY CZ DK EE FO FI FR DE GI GR GG HU IS IE IM IT JE XK LV LI LT LU MT MD MC ME NL MK NO PL PT RO RU SM RS SK SI ES SJ SE CH UA GB VA" },
  "north-america": { label: "North America", codes: "AI AG AW BS BB BZ BM BQ VG CA KY CR CU CW DM DO SV GL GD GP GT HT HN JM MQ MX MS NI PA PR BL KN LC MF PM VC SX TT TC US VI" },
  "south-america": { label: "South America", codes: "AR BO BR CL CO EC FK GF GY PY PE SR UY VE" },
  oceania: { label: "Oceania", codes: "AS AU CK FJ PF GU KI MH FM NR NC NZ NU NF MP PW PG PN WS SB TK TO TV UM VU WF" },
} as const;
export type Region = keyof typeof regions;
export const regionCodes = (region: Region) => regions[region].codes.split(" ");

// Unknown values fall back to the defaults, so any URL renders.
export function parseInsightFilters(params: { region?: unknown; range?: unknown }) {
  const region = typeof params.region === "string" && Object.hasOwn(regions, params.region) ? (params.region as Region) : null;
  const range = typeof params.range === "string" && Object.hasOwn(ranges, params.range) ? (params.range as Range) : "30d";
  return { region, range };
}

// RFC 4180 quoting; a leading = + - @ is prefixed with ' so spreadsheet apps don't run feed-supplied names as formulas.
export function toCsv(rows: (string | number | null)[][]) {
  const cell = (value: string | number | null) => {
    let text = value === null ? "" : String(value);
    if (typeof value === "string" && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
    return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
  };

  return rows.map((row) => row.map(cell).join(",")).join("\r\n") + "\r\n";
}

export function haversineKm(a: Point, b: Point) {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}

// shortcut: O(n²) over distinct cities, fine for a few thousand; use a spatial grid if it gets slow.
export function nearestDistances<T extends Point>(points: T[]) {
  return points
    .map((point, index) => {
      let km = Infinity;
      for (let other = 0; other < points.length; other++) {
        if (other !== index) km = Math.min(km, haversineKm(point, points[other]));
      }

      return { ...point, km };
    })
    .filter((point) => Number.isFinite(point.km));
}

export function median(values: number[]) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

const distanceBands = [
  ["Under 50 km", 50],
  ["50–200 km", 200],
  ["200–500 km", 500],
  ["500–1,000 km", 1000],
  ["Over 1,000 km", Infinity],
] as const;

export function distanceBuckets(km: number[]) {
  const counts = distanceBands.map(([label]) => ({ label, count: 0 }));
  for (const value of km) counts[distanceBands.findIndex(([, max]) => value < max)].count++;
  return { buckets: counts, median: median(km) };
}
