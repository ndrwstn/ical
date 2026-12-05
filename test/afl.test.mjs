import test from "node:test";
import assert from "node:assert/strict";

import { buildAflCatsCalendar } from "../src/afl-cats.mjs";

function response(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: () => null },
    text: async () => body,
    json: async () => JSON.parse(body),
    body: { cancel: async () => {} },
  };
}

function game(id, date, overrides = {}) {
  return {
    id,
    hteamid: 10,
    ateamid: 20,
    hteam: "Geelong Cats",
    ateam: "Hawthorn",
    date: `${date} 19:30:00`,
    tz: "+11:00",
    round: 1,
    venue: "M.C.G.",
    complete: 100,
    is_final: 0,
    is_grand_final: 0,
    winnerteamid: 10,
    ...overrides,
  };
}

function stubGames(t, games) {
  const original = globalThis.fetch;
  globalThis.fetch = async (url) => {
    if (url.includes("q=teams")) {
      return response(200, JSON.stringify({ teams: [{ id: 10, name: "Geelong Cats" }] }));
    }
    return response(200, JSON.stringify({ games }));
  };
  t.after(() => {
    globalThis.fetch = original;
  });
}

const pastGames = Array.from({ length: 20 }, (_, index) =>
  game(1000 + index, `2026-0${Math.min(9, 3 + Math.floor(index / 4))}-0${(index % 4) + 1}`),
);

test("AFL calendar only publishes upcoming matches", async (t) => {
  stubGames(t, [...pastGames, game(5000, "2026-12-20")]);
  const calendar = await buildAflCatsCalendar({ season: 2026, now: new Date("2026-12-05T00:00:00Z") });

  assert.match(calendar, /SUMMARY:AFL: Geelong Cats v\. Hawthorn — Round 1/);
  assert.equal((calendar.match(/BEGIN:VEVENT/g) || []).length, 1);
  assert.doesNotMatch(calendar, /2026-03/);
  assert.doesNotMatch(calendar, /Grand Final — TBA/);
});

test("AFL calendar keeps a future grand-final placeholder", async (t) => {
  stubGames(t, [...pastGames, game(5001, "2026-08-15")]);
  const calendar = await buildAflCatsCalendar({ season: 2026, now: new Date("2026-08-01T00:00:00Z") });

  assert.match(calendar, /SUMMARY:AFL Geelong Grand Final — TBA/);
  assert.match(calendar, /STATUS:TENTATIVE/);
});

test("AFL calendar refuses an incomplete season", async (t) => {
  stubGames(t, pastGames.slice(0, 5));
  await assert.rejects(
    buildAflCatsCalendar({ season: 2026, now: new Date("2026-08-01T00:00:00Z") }),
    /refusing to publish an incomplete calendar/,
  );
});
