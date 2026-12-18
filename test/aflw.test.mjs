import test from "node:test";
import assert from "node:assert/strict";

import { buildAflwCatsCalendar } from "../src/aflw-cats.mjs";

function response(body) {
  return {
    ok: true,
    status: 200,
    headers: { get: () => null },
    text: async () => JSON.stringify(body),
    json: async () => body,
    body: { cancel: async () => {} },
  };
}

function match(id, {
  start = "2026-08-15T03:00:00.000+0000",
  venue = "GMHBA Stadium",
  round = "Round 1",
  home = "Geelong Cats",
  away = "Essendon",
} = {}) {
  return {
    id,
    utcStartTime: start,
    round: { name: round, roundNumber: Number(round.replace(/\D+/g, "")) || 1 },
    home: { team: { name: home } },
    away: { team: { name: away } },
    venue: { name: venue, timezone: "Australia/Melbourne" },
    status: "CONFIRMED",
  };
}

const matches = Array.from({ length: 10 }, (_, index) =>
  match(index + 1, {
    start: `2026-0${index < 5 ? 8 : 9}-${String(5 + index).padStart(2, "0")}T03:00:00.000+0000`,
    round: `Round ${index + 1}`,
  }),
);

function stubApi(t, matchList, { seasons = [{ id: 16, year: 2026 }] } = {}) {
  const original = globalThis.fetch;
  globalThis.fetch = async (url) => {
    if (url.includes("/seasons")) {
      return response({
        seasons,
        meta: { pagination: { page: 0, numPages: 1 } },
      });
    }
    return response({
      matches: matchList,
      meta: { pagination: { page: 0, numPages: 1 } },
    });
  };
  t.after(() => {
    globalThis.fetch = original;
  });
}

test("AFLW calendar parses fixtures from the AFL API and schedules the finals placeholder", async (t) => {
  stubApi(t, matches);
  const calendar = await buildAflwCatsCalendar({ season: 2026, now: new Date("2026-08-01T00:00:00Z") });

  assert.equal((calendar.match(/BEGIN:VEVENT/g) || []).length, 11);
  assert.match(calendar, /SUMMARY:AFLW: Geelong v\. Essendon — Round 1/);
  assert.match(calendar, /DTSTART:20260805T030000Z/);
  assert.match(calendar, /SUMMARY:AFLW Grand Final — TBA/);
  assert.match(calendar, /LOCATION:GMHBA Stadium\\, 370 Moorabool Street/);
  assert.match(calendar, /UID:aflw-cats-2026-m1@ical\.ndrwstn\.github\.io/);
});

test("AFLW calendar drops past fixtures and the expired placeholder", async (t) => {
  stubApi(t, matches);
  const calendar = await buildAflwCatsCalendar({ season: 2026, now: new Date("2026-12-05T00:00:00Z") });

  assert.doesNotMatch(calendar, /BEGIN:VEVENT/);
  assert.doesNotMatch(calendar, /Grand Final — TBA/);
});

test("AFLW calendar ignores other clubs and warns about unknown venues", async (t) => {
  const withNoise = [
    ...matches,
    match(90, { home: "Carlton", away: "Richmond", round: "Round 11" }),
    match(91, { venue: "Brand New Oval", start: "2026-06-20T03:00:00.000+0000", round: "Round 11" }),
  ];
  stubApi(t, withNoise);
  const warnings = [];
  const originalWarn = console.warn;
  console.warn = (message) => warnings.push(message);
  t.after(() => {
    console.warn = originalWarn;
  });

  const calendar = await buildAflwCatsCalendar({ season: 2026, now: new Date("2026-06-01T00:00:00Z") });
  assert.equal((calendar.match(/BEGIN:VEVENT/g) || []).length, 11);
  assert.doesNotMatch(calendar, /Carlton v\. Richmond/);
  assert.ok(warnings.some((message) => message.includes("Brand New Oval")));
});

test("AFLW calendar fails loudly when the AFL API has no season for the configured year", async (t) => {
  stubApi(t, matches, { seasons: [{ id: 16, year: 2026 }] });
  await assert.rejects(
    buildAflwCatsCalendar({ season: 2027, now: new Date("2027-01-01T00:00:00Z") }),
    /no AFLW season for 2027/,
  );
});

test("AFLW calendar refuses an incomplete season", async (t) => {
  stubApi(t, matches.slice(0, 5));
  await assert.rejects(
    buildAflwCatsCalendar({ season: 2026, now: new Date("2026-08-01T00:00:00Z") }),
    /refusing to publish an incomplete calendar/,
  );
});
