import test from "node:test";
import assert from "node:assert/strict";

import { espnFixtures } from "../src/espn-cricket.mjs";

function event(overrides = {}) {
  return {
    id: "1529244",
    date: "2027-01-21T04:00:00Z",
    endDate: "2027-01-26T23:59:00Z",
    name: "India v Australia",
    description: "1st Test, Australia tour of India at Nagpur, Jan 21-25 2027",
    location: "Vidarbha Cricket Association Stadium, Nagpur",
    status: "pre",
    summary: "Scheduled",
    link: "https://www.espn.in/cricket/series/24281/game/1529244/india-vs-australia-1st-test-24281",
    notes: [
      { type: "matchnumber", text: "Test match" },
      { type: "matchdays", text: "21,22,23,24,25 January 2027 (5-day match)" },
      { type: "hoursofplay", text: "9.30 start, Lunch 11.30-12.10, Tea 14.10-14.30, Close 16.30" },
    ],
    competitors: [
      { displayName: "India", homeAway: "home", order: 1, score: "" },
      { displayName: "Australia", homeAway: "away", order: 2, score: "" },
    ],
    ...overrides,
  };
}

test("espnFixtures parses an upcoming international Test", () => {
  const [fixture] = espnFixtures([{ leagueName: "Australia tour of India 2026/27", event: event() }]);

  assert.equal(fixture.id, "espn-1529244");
  assert.deepEqual(fixture.teams, ["India", "Australia"]);
  assert.equal(fixture.women, false);
  assert.equal(fixture.label, "1st Test");
  assert.equal(fixture.series, "Australia tour of India");
  assert.equal(fixture.start, "2027-01-21T04:00:00.000Z");
  assert.equal(fixture.startDate, "2027-01-21");
  assert.equal(fixture.days, 5);
  assert.equal(fixture.completed, false);
  assert.equal(fixture.hoursOfPlay, "9.30 start, Lunch 11.30-12.10, Tea 14.10-14.30, Close 16.30");
  assert.equal(fixture.venue, "Vidarbha Cricket Association Stadium, Nagpur");
});

test("espnFixtures captures completed Test scores, result and actual match days", () => {
  const completed = event({
    id: "1525663",
    date: "2026-11-23T08:00:00Z",
    endDate: "2026-11-26T23:59:00Z",
    name: "South Africa v Bangladesh",
    description: "2nd Test, Bangladesh tour of South Africa at Centurion, Nov 23-25 2026",
    location: "SuperSport Park, Centurion",
    status: "post",
    summary: "Result",
    notes: [
      { type: "matchnumber", text: "Test no. 2648" },
      { type: "matchdays", text: "23,24,25 November 2026 (5-day match)" },
      { type: "hoursofplay", text: "10.00 start, Lunch 12.15-12.55, Tea 15.10-15.30, Close 17.30" },
    ],
    competitors: [
      { displayName: "South Africa", homeAway: "home", order: 1, score: "494/7d", winner: true },
      { displayName: "Bangladesh", homeAway: "away", order: 2, score: "91 & 184 (49.4 ov)", winner: false },
    ],
    fullStatus: {
      type: { state: "post" },
      longSummary: "South Africa won by an innings and 219 runs",
      summary: "South Africa won by an inns &amp; 219 runs",
    },
  });

  const [fixture] = espnFixtures([completed]);

  assert.equal(fixture.completed, true);
  assert.deepEqual(fixture.teams, ["South Africa", "Bangladesh"]);
  assert.equal(fixture.result, "South Africa won by an innings and 219 runs");
  assert.deepEqual(fixture.scores, ["South Africa 494/7d", "Bangladesh 91 & 184"]);
  assert.equal(fixture.startDate, "2026-11-23");
  assert.equal(fixture.endDate, "2026-11-25");
  assert.equal(fixture.days, 3);
});

test("espnFixtures handles women's Tests and cross-month match days", () => {
  const women = event({
    id: "1559001",
    date: "2027-01-28T23:30:00Z",
    name: "Pakistan Women v West Indies Women",
    description: "Only Test, West Indies Women tour of Pakistan at Karachi, Jan 29-Feb 2 2027",
    notes: [
      { type: "matchnumber", text: "Women's Test match" },
      { type: "matchdays", text: "29,30,31 January,1,2 February 2027 (5-day match)" },
    ],
    competitors: [
      { displayName: "Pakistan Women", homeAway: "home", order: 1, score: "" },
      { displayName: "West Indies Women", homeAway: "away", order: 2, score: "" },
    ],
    status: "pre",
    summary: "Scheduled",
    fullStatus: { type: { state: "pre" } },
  });

  const [fixture] = espnFixtures([women]);

  assert.deepEqual(fixture.teams, ["Pakistan", "West Indies"]);
  assert.equal(fixture.women, true);
  assert.equal(fixture.days, 5);
  assert.equal(fixture.startDate, "2027-01-29");
  assert.equal(fixture.completed, false);
});

test("espnFixtures ignores non-Tests, youth/unofficial games and placeholder teams", () => {
  const fixtures = espnFixtures([
    event({ id: "1", description: "1st ODI, Australia tour of India at Mumbai, Jan 1 2027", notes: [{ type: "matchnumber", text: "ODI" }] }),
    event({ id: "2", description: "Only Youth Test, England Under-19s tour of Pakistan at Rawalpindi, Dec 13-15 2026", notes: [{ type: "matchnumber", text: "Youth Test match" }] }),
    event({ id: "3", description: "1st unofficial Test, India A tour of New Zealand at Lincoln, Nov 7-10 2026", notes: [{ type: "matchnumber", text: "unofficial Test" }] }),
    event({ id: "4", description: "Tour Match, Ireland tour of Pakistan at Lahore, Jan 13 2027", notes: [{ type: "matchnumber", text: "Tour Match" }] }),
    event({
      id: "5",
      description: "Final, ICC World Test Championship at London, Jun 9-13 2027",
      notes: [{ type: "matchnumber", text: "Test match" }],
      competitors: [
        { displayName: "TBC", homeAway: "home", order: 1, score: "" },
        { displayName: "TBC", homeAway: "away", order: 2, score: "" },
      ],
    }),
    event({
      id: "6",
      description: "Only Test, Ireland tour of Pakistan at Lahore, Jan 13 2027",
      notes: [{ type: "matchnumber", text: "Test match" }],
      competitors: [
        { displayName: "Pakistan Shaheens", homeAway: "home", order: 1, score: "" },
        { displayName: "Ireland", homeAway: "away", order: 2, score: "" },
      ],
    }),
  ]);

  assert.equal(fixtures.length, 0);
});

test("espnFixtures includes Tests between any international teams, including Pakistan", () => {
  const [fixture] = espnFixtures([
    event({
      id: "1525010",
      date: "2026-11-09T04:30:00Z",
      endDate: "2026-11-14T23:59:00Z",
      name: "Pakistan v Sri Lanka",
      description: "1st Test, Sri Lanka tour of Pakistan at Rawalpindi, Nov 9-13 2026",
      location: "Rawalpindi Cricket Stadium",
      status: "post",
      summary: "Result",
      notes: [
        { type: "matchnumber", text: "Test no. 2647" },
        { type: "matchdays", text: "9,10,11,12,13 November 2026 (5-day match)" },
      ],
      competitors: [
        { displayName: "Pakistan", homeAway: "home", order: 1, score: "434/9d & 284/8" },
        { displayName: "Sri Lanka", homeAway: "away", order: 2, score: "446" },
      ],
      fullStatus: { type: { state: "post" }, longSummary: "Match drawn" },
    }),
  ]);

  assert.deepEqual(fixture.teams, ["Pakistan", "Sri Lanka"]);
  assert.equal(fixture.completed, true);
  assert.equal(fixture.result, "Match drawn");
  assert.deepEqual(fixture.scores, ["Pakistan 434/9d & 284/8", "Sri Lanka 446"]);
});

test("espnFixtures deduplicates repeated event IDs across monthly responses", () => {
  const repeated = event({
    id: "1559002",
    date: "2027-01-29T04:00:00Z",
    name: "India v Australia",
    description: "2nd Test, Australia tour of India at Chennai, Jan 29-Feb 2 2027",
    notes: [
      { type: "matchnumber", text: "Test match" },
      { type: "matchdays", text: "29,30,31 January,1,2 February 2027 (5-day match)" },
    ],
  });
  const fixtures = espnFixtures([repeated, repeated]);

  assert.equal(fixtures.length, 1);
  assert.equal(fixtures[0].days, 5);
});
