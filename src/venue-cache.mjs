// Persistent venue -> address cache.
//
// Nominatim returns slightly different display names for the same query over
// time, which would otherwise rewrite the UFC feed every few hours. Caching the
// resolved address in the repository keeps generated feeds stable while still
// allowing new venues to be looked up on demand.

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

export const DEFAULT_VENUE_CACHE_PATH = "data/venue-addresses.json";

export async function loadVenueCache(path = DEFAULT_VENUE_CACHE_PATH) {
  try {
    const parsed = JSON.parse(await readFile(path, "utf8"));
    return new Map(
      Object.entries(parsed).filter(([, value]) => typeof value === "string"),
    );
  } catch (error) {
    if (error.code === "ENOENT") return new Map();
    throw error;
  }
}

export async function saveVenueCache(cache, path = DEFAULT_VENUE_CACHE_PATH) {
  const sorted = Object.fromEntries(
    [...cache.entries()].sort(([left], [right]) => left.localeCompare(right)),
  );
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, `${JSON.stringify(sorted, null, 2)}\n`, "utf8");
}
