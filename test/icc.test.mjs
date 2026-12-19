import test from "node:test";
import assert from "node:assert/strict";

import { buildCalendar, caFixtures, dedupe, ecbFixtures } from "../src/icc-test-cricket.mjs";

function record({
  matchType = "TEST",
  matchDate = "2027-03-11T14:00:00+1100",
  teamA = { fullName: "Australia", type: "MEN" },
  teamB = { fullName: "England", type: "MEN" },
  venue = { id: 8, fullName: "Melbourne Cricket Ground", city: "Melbourne", country: "Australia" },
  description = "Only Test",
  tournament = "150th Anniversary Test Match",
  matchId = 114109,
  matchState = "U",
  matchStatus = { outcome: "N", text: "" },
  teamAInnings = [],
  teamBInnings = [],
  endTimestamp = null,
} = {}) {
  return {
    tournamentLabel: tournament,
    endTimestamp,
    scheduleEntry: {
      matchType,
      matchDate,
      description,
      matchId: { id: matchId },
      matchState,
      matchStatus,
      team1: { team: teamA, innings: teamAInnings },
      team2: { team: teamB, innings: teamBInnings },
      venue,
    },
  };
}

function fixture(overrides = {}) {
  return {
    id: "ecb-113400",
    teams: ["Australia", "England"],
    women: false,
    label: "5th Test",
    series: "England in Australia",
    start: "2026-01-04T23:30:00.000Z",
    startDate: "2026-01-04",
    completed: false,
    endedAt: "",
    endDate: "",
    result: "",
    scores: [],
    days: 5,
    venue: "Melbourne Cricket Ground, Brunton Avenue, Richmond VIC 3002, Australia",
    sourceUrl: "https://www.ecb.co.uk/england/men/fixtures",
    ...overrides,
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

test("ecbFixtures ignores non-Tests and placeholder or youth teams while including other internationals", () => {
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

  assert.equal(fixtures.length, 1);
  assert.deepEqual(fixtures[0].teams, ["Ireland", "Bangladesh"]);
});

test("ecbFixtures captures the result, actual end date and innings scores of completed Tests", () => {
  const [completed] = ecbFixtures([
    record({
      matchDate: "2026-01-04T10:30:00+1100",
      description: "5th Test",
      tournament: "England in Australia",
      matchState: "C",
      matchStatus: { outcome: "A", text: "Australia win by 5 wickets" },
      teamAInnings: [
        { inningsNumber: 2, runs: 567, wkts: 10, declared: false },
        { inningsNumber: 4, runs: 161, wkts: 5, declared: false },
      ],
      teamBInnings: [
        { inningsNumber: 1, runs: 384, wkts: 10, declared: false },
        { inningsNumber: 3, runs: 342, wkts: 10, declared: false },
      ],
      endTimestamp: "2026-01-08T14:29:06+1100",
    }),
  ]);

  assert.equal(completed.completed, true);
  assert.equal(completed.result, "Australia win by 5 wickets");
  assert.deepEqual(completed.scores, ["Australia 567 & 161/5", "England 384 & 342"]);
  assert.equal(completed.startDate, "2026-01-04");
  assert.equal(completed.endDate, "2026-01-08");
  assert.equal(completed.endedAt, "2026-01-08T14:29:06+1100");
});

test("caFixtures captures completed Test scores and venue-local dates", () => {
  const [completed] = caFixtures([
    {
      id: 40186,
      name: "2nd Test",
      startDateTime: "2026-12-17T00:30:00Z",
      endDateTime: "2026-12-21T05:00:00Z",
      gameType: "Test",
      isCompleted: true,
      isWomensMatch: false,
      numberOfDays: 5,
      resultText: "Australia won by 7 wickets",
      competition: { name: "Australia v New Zealand Tests 2026-27 - Men" },
      venue: { name: "Adelaide Oval", location: "Adelaide" },
      homeTeam: { id: 23, name: "Australia Men" },
      awayTeam: { id: 25, name: "New Zealand Men" },
      innings: [
        { battingTeamId: 23, inningNumber: 2, runsScored: 400, numberOfWicketsFallen: 10 },
        { battingTeamId: 25, inningNumber: 1, runsScored: 300, numberOfWicketsFallen: 10 },
        { battingTeamId: 23, inningNumber: 4, runsScored: 50, numberOfWicketsFallen: 2, isDeclared: false },
        { battingTeamId: 25, inningNumber: 3, runsScored: 150, numberOfWicketsFallen: 10 },
      ],
    },
  ], "https://example.com/series");

  assert.equal(completed.completed, true);
  assert.equal(completed.result, "Australia won by 7 wickets");
  assert.deepEqual(completed.scores, ["Australia 400 & 50/2", "New Zealand 300 & 150"]);
  assert.equal(completed.startDate, "2026-12-17");
  assert.equal(completed.endDate, "2026-12-21");
});

test("buildCalendar keeps future days of an in-progress Test after its start passes the cutoff", () => {
  const calendar = buildCalendar([fixture({
    start: "2026-12-17T08:00:00.000Z",
    startDate: "2026-12-17",
  })], new Date("2026-12-19T00:00:00Z"));

  assert.equal((calendar.match(/BEGIN:VEVENT/g) || []).length, 4);
  assert.doesNotMatch(calendar, /Day 1\r/);
  assert.match(calendar, /SUMMARY:Australia v\. England — 5th Test — Day 2/);
  assert.match(calendar, /SUMMARY:Australia v\. England — 5th Test — Day 5/);
});

test("buildCalendar converts a completed Test into an all-day result event with scores", () => {
  const completed = fixture({
    completed: true,
    endedAt: "2026-01-08T03:29:06.000Z",
    endDate: "2026-01-08",
    result: "Australia win by 5 wickets",
    scores: ["Australia 567 & 161/5", "England 384 & 342"],
  });
  const calendar = buildCalendar([completed], new Date("2026-01-09T12:00:00Z"));
  const unfolded = calendar.replace(/\r\n[ \t]/g, "");

  assert.equal((calendar.match(/BEGIN:VEVENT/g) || []).length, 1);
  assert.ok(unfolded.includes("UID:ecb-113400-result@ical.ndrwstn.github.io"));
  assert.ok(unfolded.includes("DTSTART;VALUE=DATE:20260104"));
  assert.ok(unfolded.includes("DTEND;VALUE=DATE:20260109"));
  assert.ok(unfolded.includes("SUMMARY:Australia v. England — 5th Test (final)"));
  assert.ok(unfolded.includes("DESCRIPTION:Result: Australia win by 5 wickets\\nScores: Australia 567 & 161/5\\; England 384 & 342"));
  assert.doesNotMatch(calendar, /-day-\d/);
  assert.doesNotMatch(calendar, /VALARM/);
});

test("buildCalendar keeps completed results within the two-month window", () => {
  const completed = fixture({
    completed: true,
    endedAt: "2026-01-08T03:29:06.000Z",
    endDate: "2026-01-08",
    result: "Australia win by 5 wickets",
    scores: ["Australia 567 & 161/5", "England 384 & 342"],
  });
  const calendar = buildCalendar([completed], new Date("2026-03-08T00:00:00Z"));

  assert.equal((calendar.match(/BEGIN:VEVENT/g) || []).length, 1);
  assert.match(calendar, /DTSTART;VALUE=DATE:20260104/);
});

test("buildCalendar drops completed results after the retention window", () => {
  const completed = fixture({
    completed: true,
    endedAt: "2026-01-08T03:29:06.000Z",
    endDate: "2026-01-08",
    result: "Australia win by 5 wickets",
    scores: ["Australia 567 & 161/5", "England 384 & 342"],
  });
  const calendar = buildCalendar([completed], new Date("2026-04-01T00:00:00Z"));

  assert.doesNotMatch(calendar, /BEGIN:VEVENT/);
});

test("dedupe collapses the same fixture from multiple boards", () => {
  const fixture = { teams: ["England", "India"], women: false, start: "2027-03-12T11:00:00.000Z", startDate: "2027-03-12", label: "1st Test" };
  const deduped = dedupe([fixture, { ...fixture, label: "1st Test" }]);
  assert.equal(deduped.length, 1);
});

test("dedupe tolerates reversed team order and slight time differences across sources", () => {
  const left = {
    teams: ["Pakistan", "West Indies"],
    women: false,
    start: "2027-03-12T04:00:00.000Z",
    startDate: "2027-03-12",
    label: "1st Test",
  };
  const right = {
    ...left,
    teams: ["West Indies", "Pakistan"],
    start: "2027-03-12T04:15:00.000Z",
  };
  const deduped = dedupe([left, right]);
  assert.equal(deduped.length, 1);
  assert.deepEqual(deduped[0].teams, ["Pakistan", "West Indies"]);
});
