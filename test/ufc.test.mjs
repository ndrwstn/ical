import test from "node:test";
import assert from "node:assert/strict";

import { buildCalendar, cleanEventName } from "../src/ufc.mjs";

function response(body) {
  return {
    ok: true,
    status: 200,
    headers: { get: () => null },
    text: async () => body,
    json: async () => JSON.parse(body),
    body: { cancel: async () => {} },
  };
}

const future = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

const eventsPage = `<html><body>
<script type="application/ld+json">{"@type":"Event","name":"UFC 999: Test Card","startDate":"${future}","url":"https://www.ufc.com/event/ufc-999"}</script>
</body></html>`;

const eventPage = `<html><body>
<div class="field--name-venue"><div class="field__item">Test Arena</div></div>
</body></html>`;

function stubFetch(t, nominatimBody) {
  const calls = { nominatim: 0 };
  const original = globalThis.fetch;
  globalThis.fetch = async (url) => {
    if (url.startsWith("https://nominatim.openstreetmap.org/")) {
      calls.nominatim += 1;
      return response(nominatimBody);
    }
    if (url === "https://www.ufc.com/events") return response(eventsPage);
    return response(eventPage);
  };
  t.after(() => {
    globalThis.fetch = original;
  });
  return calls;
}

test("UFC calendar uses cached venue addresses without calling Nominatim", async (t) => {
  const calls = stubFetch(t, JSON.stringify([{ display_name: "Unused" }]));
  const venueCache = new Map([["Test Arena", "Test Arena, 1 Test Street"]]);

  const calendar = await buildCalendar({ venueCache });

  assert.match(calendar, /LOCATION:Test Arena\\, 1 Test Street/);
  assert.equal(calls.nominatim, 0);
});

test("UFC calendar resolves and caches unknown venues", async (t) => {
  const calls = stubFetch(t, JSON.stringify([{ display_name: "Test Arena, Resolved Road" }]));
  const venueCache = new Map();

  const calendar = await buildCalendar({ venueCache });

  assert.match(calendar, /LOCATION:Test Arena\\, Resolved Road/);
  assert.equal(calls.nominatim, 1);
  assert.equal(venueCache.get("Test Arena"), "Test Arena, Resolved Road");
});

test("UFC event names drop venue sponsor prefixes", () => {
  assert.equal(cleanEventName("Crypto.com UFC 331: Topuria v. Gaethje"), "UFC 331: Topuria v. Gaethje");
  assert.equal(cleanEventName("UFC Fight Night: Test"), "UFC Fight Night: Test");
});
