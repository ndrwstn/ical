// Nominatim (OpenStreetMap) lookups that respect the usage policy:
// https://operations.osmfoundation.org/policies/nominatim/
//
// Requests are serialized at least `minIntervalMs` apart, results are cached
// for the lifetime of the process, and failures fall back to the venue name so
// a geocoding outage never fails the calendar run.

import { request } from "./http.mjs";

const NOMINATIM_URL = "https://nominatim.openstreetmap.org/search";
const USER_AGENT = "ndrwstn-ical/1.0 (+https://github.com/ndrwstn/ical)";

function sleep(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

export function createNominatimLookup({ minIntervalMs = 1_100, timeout = 10_000 } = {}) {
  const cache = new Map();
  let queue = Promise.resolve();
  let lastRequestAt = 0;

  return async function lookupAddress(venue) {
    if (!venue) return "";
    if (cache.has(venue)) return cache.get(venue);

    const url = `${NOMINATIM_URL}?format=jsonv2&limit=1&q=${encodeURIComponent(venue)}`;
    const run = queue.then(async () => {
      if (cache.has(venue)) return cache.get(venue);
      const wait = Math.max(0, minIntervalMs - (Date.now() - lastRequestAt));
      if (wait > 0) await sleep(wait);
      try {
        const response = await request(url, {
          attempts: 2,
          timeout,
          headers: { "user-agent": USER_AGENT, "accept-language": "en" },
        });
        const result = await response.json();
        const address = result?.[0]?.display_name || venue;
        cache.set(venue, address);
        return address;
      } catch {
        cache.set(venue, venue);
        return venue;
      } finally {
        lastRequestAt = Date.now();
      }
    });
    // Keep the chain alive even if this lookup rejects unexpectedly.
    queue = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  };
}

export const lookupAddress = createNominatimLookup();
