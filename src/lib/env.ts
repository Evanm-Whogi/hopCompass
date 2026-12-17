// Runtime (server) configuration. Values live in .env; .env.example lists them all.
type EnvName =
  | "SITE_URL"
  | "IPERF3_SOURCE_URL"
  | "ATLAS_API_URL"
  | "ATLAS_API_KEY"
  | "ATLAS_DAILY_CREDIT_CAP"
  | "IPMAP_URL"
  | "REQUESTER_HASH_SALT"
  | "ASN_DNS_ZONE"
  | "RIPESTAT_URL"
  | "PEERINGDB_URL"
  | "SPEEDTEST_SOURCE_URL"
  | "GEONAMES_CITIES_URL"
  | "MAP_STYLE_LIGHT_URL"
  | "MAP_STYLE_DARK_URL";

export function requireEnv(name: EnvName) {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set; see .env.example`);
  return value;
}
