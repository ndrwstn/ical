import test from "node:test";
import assert from "node:assert/strict";

import { currentSeasonYear } from "../src/config.mjs";

test("currentSeasonYear follows the Australian calendar year", () => {
  assert.equal(currentSeasonYear(new Date("2026-06-01T00:00:00Z")), 2026);
  assert.equal(currentSeasonYear(new Date("2026-12-31T14:00:00Z")), 2027);
  assert.equal(currentSeasonYear(new Date("2026-12-31T12:00:00Z")), 2026);
});
