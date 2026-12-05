import { mkdir, writeFile } from "node:fs/promises";
import { buildCalendar } from "../src/ufc.mjs";
import { loadVenueCache, saveVenueCache } from "../src/venue-cache.mjs";

await mkdir("public", { recursive: true });
const venueCache = await loadVenueCache();
await writeFile("public/ufc.ics", await buildCalendar({ venueCache }), "utf8");
await saveVenueCache(venueCache);
