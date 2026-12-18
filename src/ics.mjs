// Shared iCalendar (RFC 5545) helpers.
//
// Property values are escaped first and folded afterwards: a folded line is
// transparent to consumers, so folding the escaped text is safe and keeps the
// escaping intact.

const CRLF = "\r\n";
const encoder = new TextEncoder();

/** Maximum octets per content line, excluding the trailing CRLF. */
export const ICS_LINE_LIMIT = 75;

export function escapeText(value = "") {
  return String(value)
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");
}

/** Formats a Date as an iCalendar UTC timestamp (e.g. 20261205T185023Z). */
export function formatUtc(date) {
  return new Date(date).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

/** Formats a Date or YYYY-MM-DD string as an iCalendar DATE value (e.g. 20261205). */
export function formatDate(date) {
  if (typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date)) return date.replaceAll("-", "");
  return new Date(date).toISOString().slice(0, 10).replaceAll("-", "");
}

/**
 * Folds one content line at 75 UTF-8 octets, prefixing continuation lines with
 * a single space. Code points are never split across lines.
 */
export function foldLine(line) {
  const parts = [];
  let current = "";
  let currentBytes = 0;
  for (const character of String(line)) {
    const bytes = encoder.encode(character).length;
    if (currentBytes + bytes > ICS_LINE_LIMIT) {
      parts.push(current);
      current = ` ${character}`;
      currentBytes = 1 + bytes;
    } else {
      current += character;
      currentBytes += bytes;
    }
  }
  parts.push(current);
  return parts.join(CRLF);
}

/**
 * Returns the unfolded lines of a VEVENT.
 *
 * @param {object} options
 * @param {string} options.uid        Full UID value, including the domain.
 * @param {string} [options.stamp]    Pre-formatted DTSTAMP; defaults to now.
 * @param {Date|string|number} options.start
 * @param {Date|string|number} options.end
 * @param {string} [options.summary]
 * @param {string} [options.location]
 * @param {string} [options.description]
 * @param {string} [options.url]
 * @param {string} [options.status]
 * @param {boolean} [options.allDay]  Emit DATE-only start/end values.
 * @param {boolean} [options.alarm]   Emit a display alarm at event start.
 */
export function eventLines({
  uid,
  stamp,
  start,
  end,
  summary,
  location,
  description,
  url,
  status = "CONFIRMED",
  allDay = false,
  alarm = true,
}) {
  const lines = [
    "BEGIN:VEVENT",
    `UID:${uid}`,
    `DTSTAMP:${stamp || formatUtc(new Date())}`,
  ];
  if (allDay) {
    lines.push(`DTSTART;VALUE=DATE:${formatDate(start)}`);
    lines.push(`DTEND;VALUE=DATE:${formatDate(end)}`);
  } else {
    lines.push(`DTSTART:${formatUtc(start)}`);
    lines.push(`DTEND:${formatUtc(end)}`);
  }
  if (summary !== undefined) lines.push(`SUMMARY:${escapeText(summary)}`);
  if (location !== undefined) lines.push(`LOCATION:${escapeText(location)}`);
  if (description !== undefined) lines.push(`DESCRIPTION:${escapeText(description)}`);
  if (url !== undefined) lines.push(`URL:${url}`);
  if (status) lines.push(`STATUS:${status}`);
  if (alarm && !allDay) {
    lines.push(
      "BEGIN:VALARM",
      "TRIGGER:PT0M",
      "ACTION:DISPLAY",
      `DESCRIPTION:${escapeText(summary || "")}`,
      "END:VALARM",
    );
  }
  lines.push("END:VEVENT");
  return lines;
}

/** Returns the unfolded lines of a VCALENDAR wrapping the given VEVENTs. */
export function calendarLines({ prodid, name, events }) {
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    `PRODID:${prodid}`,
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${name}`,
    ...events.flat(),
    "END:VCALENDAR",
  ];
}

/** Folds and joins lines into a complete iCalendar document. */
export function serialize(lines) {
  return `${lines.map(foldLine).join(CRLF)}${CRLF}`;
}
