import test from "node:test";
import assert from "node:assert/strict";

import { ecbFixtures, dedupe } from "../src/icc-test-cricket.mjs";

function record({
  matchType = "TEST",
  matchDate = "2027-03-11T14:00:00+1100",
  teamA = { fullName: "Australia", type: "MEN" },
  teamB = { fullName: "England", type: "MEN" },
  venue = { id: 8, fullName: "Melbourne Cricket Ground", city: "Melbourne", country: "Australia" },
  description = "Only Test",
  tournament = "150th Anniversary Test Match",
  matchId = 114109,
} = {}) {
  return {
    tournamentLabel: tournament,
    scheduleEntry: {
      matchType,
      matchDate,
      description,
      matchId: { id: matchId },
      team1: { team: teamA },
      team2: { team: teamB },
      venue,
    },
  };
}

test("ecbFixtures reads Tests from the Pulselive fixture feed", () => {
  const fixtures = ecbFixtures([
    record(),
    record({
      matchDate: "2027-05-28T11:00:00+0100",
      teamA: { fullName: "England", type: "MEN" },
      teamB: { fullName: "Bangladesh", type: "MEN" },
      venue: { id: 18, fullName: "Lord's Cricket Ground", city: "Lord's", country: "England" },
      description: "Only Test",
      tournament: "Bangladesh in England",
      matchId: 114110,
    }),
    record({
      matchDate: "2027-06-24T11:00:00+0100",
      teamA: { fullName: "England Women", type: "WOMEN" },
      teamB: { fullName: "Australia Women", type: "WOMEN" },
      venue: { id: 20, fullName: "Headingley", city: "Leeds", country: "England" },
      description: "Only Test",
      tournament: "Australia Women in England",
      matchId: 114111,
    }),
  ]);

  assert.equal(fixtures.length, 3);
  assert.deepEqual(fixtures[0].teams, ["Australia", "England"]);
  assert.equal(fixtures[0].start, "2027-03-11T03:00:00.000Z");
  assert.equal(fixtures[0].days, 5);
  assert.equal(fixtures[0].venue, "Melbourne Cricket Ground, Brunton Avenue, Richmond VIC 3002, Australia");
  assert.equal(fixtures[0].sourceUrl, "https://www.ecb.co.uk/england/men/fixtures");

  assert.deepEqual(fixtures[2].teams, ["England", "Australia"]);
  assert.equal(fixtures[2].women, true);
  assert.equal(fixtures[2].days, 4);
  assert.equal(fixtures[2].sourceUrl, "https://www.ecb.co.uk/england/women/fixtures");
});

test("ecbFixtures ignores non-Tests, untracked pairings and placeholder teams", () => {
  const fixtures = ecbFixtures([
    record({ matchType: "ODI" }),
    record({
      teamA: { fullName: "Ireland", type: "MEN" },
      teamB: { fullName: "Bangladesh", type: "MEN" },
    }),
    record({
      teamA: { fullName: "Home Tbc", type: "MEN" },
      teamB: { fullName: "Away Tbc", type: "MEN" },
    }),
    record({
      teamA: { fullName: "England Under-19s", type: "MEN" },
      teamB: { fullName: "Bangladesh Under-19s", type: "MEN" },
    }),
  ]);

  assert.equal(fixtures.length, 0);
});

test("dedupe collapses the same fixture from multiple boards", () => {
  const fixture = { teams: ["England", "India"], women: false, start: "2027-03-12T11:00:00.000Z", label: "1st Test" };
  const deduped = dedupe([fixture, { ...fixture, label: "1st Test" }]);
  assert.equal(deduped.length, 1);
});
