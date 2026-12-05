import test from "node:test";
import assert from "node:assert/strict";

import { buildAflwCatsCalendar } from "../src/aflw-cats.mjs";

const MONTHS = ["", "January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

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

function fixtureRow({ round, venue = "GMHBA Stadium", day, month, time = "1.05pm" }) {
  return `${round} Geelong v. Essendon ${venue} Saturday ${day} ${MONTHS[month]}, ${time}`;
}

function fixturePage(rows, { season = 2026 } = {}) {
  return `<html><body><p>Geelong's ${season} AFLW Fixture</p><p>${rows.join("<br>")}</p><p>Today's Must Read</p></body></html>`;
}

function stubPage(t, html) {
  const original = globalThis.fetch;
  globalThis.fetch = async () => response(html);
  t.after(() => {
    globalThis.fetch = original;
  });
}

const rows = Array.from({ length: 10 }, (_, index) =>
  fixtureRow({ round: index + 1, day: 5 + index, month: index < 5 ? 8 : 9 }),
);

test("AFLW calendar parses fixtures and schedules the finals placeholder", async (t) => {
  stubPage(t, fixturePage(rows));
  const calendar = await buildAflwCatsCalendar({ season: 2026, now: new Date("2026-08-01T00:00:00Z") });

  assert.equal((calendar.match(/BEGIN:VEVENT/g) || []).length, 11);
  assert.match(calendar, /SUMMARY:AFLW: Geelong v\. Essendon — Round 1/);
  assert.match(calendar, /SUMMARY:AFLW Grand Final — TBA/);
  assert.match(calendar, /LOCATION:GMHBA Stadium\\, 370 Moorabool Street/);
});

test("AFLW calendar drops past fixtures and the expired placeholder", async (t) => {
  stubPage(t, fixturePage(rows));
  const calendar = await buildAflwCatsCalendar({ season: 2026, now: new Date("2026-12-05T00:00:00Z") });

  assert.doesNotMatch(calendar, /BEGIN:VEVENT/);
  assert.doesNotMatch(calendar, /Grand Final — TBA/);
});

test("AFLW calendar warns about venues missing from the address list", async (t) => {
  const withUnknown = [...rows, fixtureRow({ round: 11, venue: "Brand New Oval", day: 20, month: 9 })];
  stubPage(t, fixturePage(withUnknown));
  const warnings = [];
  const originalWarn = console.warn;
  console.warn = (message) => warnings.push(message);
  t.after(() => {
    console.warn = originalWarn;
  });

  const calendar = await buildAflwCatsCalendar({ season: 2026, now: new Date("2026-08-01T00:00:00Z") });
  assert.equal((calendar.match(/BEGIN:VEVENT/g) || []).length, 11);
  assert.ok(warnings.some((message) => message.includes("Brand New Oval")));
});

test("AFLW calendar fails loudly when the fixture page is for another season", async (t) => {
  stubPage(t, fixturePage(rows, { season: 2026 }));
  await assert.rejects(
    buildAflwCatsCalendar({ season: 2027, now: new Date("2027-01-01T00:00:00Z") }),
    /no 2027 fixture table/,
  );
});

test("AFLW calendar does not let a TBC row swallow the next round", async (t) => {
  const withTbc = [
    "1 North Melbourne v. Geelong Marvel Stadium TBC",
    ...Array.from({ length: 10 }, (_, index) =>
      fixtureRow({ round: index + 2, day: 5 + index, month: index < 5 ? 8 : 9 }),
    ),
  ];
  stubPage(t, fixturePage(withTbc));
  const warnings = [];
  const originalWarn = console.warn;
  console.warn = (message) => warnings.push(message);
  t.after(() => {
    console.warn = originalWarn;
  });

  const calendar = await buildAflwCatsCalendar({ season: 2026, now: new Date("2026-08-01T00:00:00Z") });
  assert.match(calendar, /SUMMARY:AFLW: Geelong v\. Essendon — Round 2/);
  assert.ok(warnings.some((message) => message.includes("rounds without a scheduled venue/time")));
});
