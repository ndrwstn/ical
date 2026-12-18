import test from "node:test";
import assert from "node:assert/strict";

import {
  ICS_LINE_LIMIT,
  calendarLines,
  escapeText,
  eventLines,
  foldLine,
  formatDate,
  formatUtc,
  serialize,
} from "../src/ics.mjs";

const encoder = new TextEncoder();
const unfold = (value) => value.replace(/\r\n[ \t]/g, "");

test("escapeText escapes the RFC 5545 special characters", () => {
  assert.equal(escapeText("a,b;c\\d"), "a\\,b\\;c\\\\d");
  assert.equal(escapeText("line one\nline two"), "line one\\nline two");
  assert.equal(escapeText("windows\r\nline"), "windows\\nline");
  // Backslashes are escaped before newlines are introduced.
  assert.equal(escapeText("\\n"), "\\\\n");
});

test("formatUtc renders a UTC timestamp without separators", () => {
  assert.equal(formatUtc(new Date("2026-12-05T18:50:23.123Z")), "20261205T185023Z");
  assert.equal(formatUtc("2026-01-02T03:04:05Z"), "20260102T030405Z");
});

test("formatDate renders an iCalendar DATE value", () => {
  assert.equal(formatDate("2026-01-04"), "20260104");
  assert.equal(formatDate(new Date("2026-01-04T00:00:00Z")), "20260104");
});

test("foldLine leaves short lines untouched", () => {
  const line = "SUMMARY:short";
  assert.equal(foldLine(line), line);
});

test("foldLine keeps the first line within the octet limit", () => {
  const line = `DESCRIPTION:${"a".repeat(100)}`;
  const folded = foldLine(line);
  const parts = folded.split("\r\n");
  assert.ok(parts.length > 1);
  for (const part of parts) assert.ok(encoder.encode(part).length <= ICS_LINE_LIMIT);
  for (const part of parts.slice(1)) assert.match(part, /^ /);
  assert.equal(unfold(folded), line);
});

test("foldLine does not split multi-byte code points", () => {
  // 40 * 2-byte characters = 80 octets, so a fold is required.
  const line = `SUMMARY:${"é".repeat(40)}`;
  const folded = foldLine(line);
  const parts = folded.split("\r\n");
  assert.ok(parts.length > 1);
  for (const part of parts) {
    assert.ok(encoder.encode(part).length <= ICS_LINE_LIMIT);
    assert.ok(!part.endsWith("\uFFFD"));
  }
  assert.equal(unfold(folded), line);
});

test("foldLine does not split surrogate pairs", () => {
  const line = `SUMMARY:${"😀".repeat(30)}`;
  const folded = foldLine(line);
  assert.equal(unfold(folded), line);
  for (const part of folded.split("\r\n")) assert.ok(!/[\uD800-\uDBFF]$/.test(part));
});

test("serialize emits CRLF-separated lines with trailing CRLF", () => {
  const output = serialize(["BEGIN:VCALENDAR", "VERSION:2.0", "END:VCALENDAR"]);
  assert.equal(output, "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nEND:VCALENDAR\r\n");
});

test("eventLines and calendarLines build a complete event", () => {
  const stamp = formatUtc(new Date("2026-12-05T00:00:00Z"));
  const event = eventLines({
    uid: "example@ical.ndrwstn.github.io",
    stamp,
    start: "2026-12-06T01:00:00Z",
    end: "2026-12-06T02:00:00Z",
    summary: "Fighter A v. Fighter B, Main Card",
    location: "Somewhere; VIC",
    description: "Line one\nLine two",
    url: "https://example.com/event",
  });
  assert.equal(event[0], "BEGIN:VEVENT");
  assert.equal(event.at(-1), "END:VEVENT");
  assert.ok(event.includes("SUMMARY:Fighter A v. Fighter B\\, Main Card"));
  assert.ok(event.includes("LOCATION:Somewhere\\; VIC"));
  assert.ok(event.includes("DESCRIPTION:Line one\\nLine two"));
  assert.ok(event.includes("DTSTART:20261206T010000Z"));
  assert.ok(event.includes("DTSTAMP:20261205T000000Z"));
  assert.ok(event.includes("TRIGGER:PT0M"));

  const calendar = serialize(
    calendarLines({ prodid: "-//Test//EN", name: "Test", events: [event] }),
  );
  assert.ok(calendar.startsWith("BEGIN:VCALENDAR\r\n"));
  assert.ok(calendar.endsWith("END:VCALENDAR\r\n"));
  assert.ok(calendar.includes("X-WR-CALNAME:Test\r\n"));
  assert.ok(calendar.includes("BEGIN:VEVENT\r\n"));
});

test("eventLines supports all-day events without a display alarm", () => {
  const event = eventLines({
    uid: "result@ical.ndrwstn.github.io",
    stamp: "20260109T000000Z",
    start: "2026-01-04",
    end: "2026-01-09",
    allDay: true,
    summary: "Australia v. England — 5th Test (final)",
    description: "Result: Australia win by 5 wickets",
  });
  assert.ok(event.includes("DTSTART;VALUE=DATE:20260104"));
  assert.ok(event.includes("DTEND;VALUE=DATE:20260109"));
  assert.ok(!event.includes("VALARM"));
  assert.ok(!event.some((line) => line.startsWith("TRIGGER:")));
});

test("built calendars respect the 75-octet limit on every line", () => {
  const event = eventLines({
    uid: "long@ical.ndrwstn.github.io",
    start: "2026-12-06T01:00:00Z",
    end: "2026-12-06T02:00:00Z",
    summary: "😀".repeat(40),
    description: "Fight card\n".repeat(30),
  });
  const calendar = serialize(
    calendarLines({ prodid: "-//Test//EN", name: "Test", events: [event] }),
  );
  for (const line of calendar.split("\r\n")) {
    assert.ok(encoder.encode(line).length <= ICS_LINE_LIMIT, `line too long: ${line}`);
  }
});
