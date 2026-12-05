import test from "node:test";
import assert from "node:assert/strict";

import { ecbDate, ecbFixtures, dedupe } from "../src/icc-test-cricket.mjs";

test("ecbDate uses the configured fixture year", () => {
  assert.equal(ecbDate("12 March"), "2027-03-12T11:00:00.000Z");
  assert.equal(ecbDate("no date here"), null);
});

test("ecbFixtures reads a Test entry from an ECB paragraph", () => {
  const html = `<p><strong>England Men v India</strong><br>1st Test – Lord's, London, 12 March<br>2nd Test – The Kia Oval, London, 24 June</p>`;
  const fixtures = ecbFixtures(html);
  assert.equal(fixtures.length, 2);
  assert.deepEqual(fixtures[0].teams, ["England", "India"]);
  assert.equal(fixtures[0].days, 5);
  assert.equal(fixtures[0].start, "2027-03-12T11:00:00.000Z");
  assert.equal(fixtures[0].sourceUrl, "https://www.ecb.co.uk/news/4539854");
});

test("dedupe collapses the same fixture from multiple boards", () => {
  const fixture = { teams: ["England", "India"], women: false, start: "2027-03-12T11:00:00.000Z", label: "1st Test" };
  const deduped = dedupe([fixture, { ...fixture, label: "1st Test" }]);
  assert.equal(deduped.length, 1);
});
