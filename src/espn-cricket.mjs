import { cleanTeam, eligible, isWomen } from "./cricket-common.mjs";
import { fetchJson } from "./http.mjs";

const ESPN_HEADER_URL = "https://site.web.api.espn.com/apis/personalized/v2/scoreboard/header?sport=cricket&dates=";
const USER_AGENT = "ndrwstn-ical/1.0 (+https://github.com/ndrwstn/ical)";
const MONTHS = [
  "january", "february", "march", "april", "may", "june",
  "july", "august", "september", "october", "november", "december",
];

function sleep(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

function decodeEntities(value = "") {
  return String(value)
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&#x27;/gi, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&#x2019;/g, "’")
    .trim();
}

function localDatePart(value) {
  if (typeof value === "string") {
    const match = value.match(/^(\d{4}-\d{2}-\d{2})T/);
    if (match) return match[1];
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString().slice(0, 10);
}

function parseDayNumbers(text) {
  const days = [];
  for (const part of String(text).split(",")) {
    const range = part.trim().match(/^(\d{1,2})\s*-\s*(\d{1,2})$/);
    if (range) {
      for (let day = Number(range[1]); day <= Number(range[2]); day += 1) days.push(day);
      continue;
    }
    for (const token of part.trim().split(/\s+/)) {
      if (/^\d{1,2}$/.test(token)) days.push(Number(token));
    }
  }
  return days;
}

function parseMatchDays(text, fallbackYear) {
  if (!text) return null;
  const cleaned = String(text).replace(/\s*\([^)]*\)\s*$/, "").trim();
  const years = [...cleaned.matchAll(/\b(?:19|20)\d{2}\b/g)].map((match) => Number(match[0]));
  const defaultYear = years.length ? years[years.length - 1] : fallbackYear;
  const pattern = new RegExp(
    `([0-9][0-9,\\s-]*?)\\s+(${MONTHS.join("|")})(?:\\s+(\\d{4}))?`,
    "gi",
  );
  const dates = [];
  let previousMonth = -1;
  let carriedYear = null;
  for (const match of cleaned.matchAll(pattern)) {
    const month = MONTHS.indexOf(match[2].toLowerCase());
    if (month < 0) continue;
    let year;
    if (match[3]) {
      year = Number(match[3]);
    } else if (carriedYear != null) {
      year = previousMonth >= 0 && month < previousMonth ? carriedYear + 1 : carriedYear;
    } else {
      year = defaultYear;
    }
    carriedYear = year;
    previousMonth = month;
    for (const day of parseDayNumbers(match[1])) {
      dates.push(`${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`);
    }
  }
  return dates.length ? dates : null;
}

function isTestEvent(event) {
  const description = event.description || "";
  const label = description.split(",")[0];
  const notes = Array.isArray(event.notes) ? event.notes : [];
  const matchNumber = notes.find((note) => note?.type === "matchnumber")?.text || "";
  const marker = `${label} ${matchNumber}`;
  if (/youth|under-?19|u19|unofficial/i.test(marker)) return false;
  return /\btest\b/i.test(label) || /\btest\b/i.test(matchNumber);
}

function cleanScore(value = "") {
  return String(value)
    .replace(/\s*\([^)]*\bov\b[^)]*\)\s*$/i, "")
    .trim();
}

function competitorRank(competitor) {
  if (competitor?.homeAway === "home") return 0;
  if (competitor?.homeAway === "away") return 1;
  return Number(competitor?.order) || 2;
}

function monthsFor(now) {
  const months = [];
  for (let offset = -3; offset <= 18; offset += 1) {
    const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + offset, 1));
    months.push(`${date.getUTCFullYear()}${String(date.getUTCMonth() + 1).padStart(2, "0")}`);
  }
  return months;
}

async function fetchHeaderPayload(dateCode, attempts = 3) {
  return fetchJson(`${ESPN_HEADER_URL}${dateCode}`, {
    attempts,
    baseDelayMs: 1_200,
    headers: { "user-agent": USER_AGENT, accept: "application/json" },
  });
}

function collectHeaderPayload(payload, records) {
  let added = 0;
  for (const league of payload?.sports?.[0]?.leagues || []) {
    for (const event of league.events || []) {
      records.push({ leagueName: league.name || "", event });
      added += 1;
    }
  }
  return added;
}

export async function fetchEspnFixtureRecords({ now = new Date() } = {}) {
  const months = monthsFor(now);
  const records = [];
  let successfulResponses = 0;
  for (const [index, month] of months.entries()) {
    let monthLoaded = false;
    try {
      const payload = await fetchHeaderPayload(month, 3);
      collectHeaderPayload(payload, records);
      successfulResponses += 1;
      monthLoaded = true;
    } catch {
      // Some busy months time out at ESPN's gateway; fall back to sampling
      // days (a Test spans at least four days, so every third day catches it).
    }
    if (!monthLoaded) {
      const year = Number(month.slice(0, 4));
      const monthNumber = Number(month.slice(4, 6));
      const daysInMonth = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
      const sampleDays = [];
      for (let day = 1; day <= daysInMonth; day += 3) sampleDays.push(day);
      let loadedDays = 0;
      for (const [dayIndex, day] of sampleDays.entries()) {
        const dateCode = `${month}${String(day).padStart(2, "0")}`;
        try {
          const payload = await fetchHeaderPayload(dateCode, 2);
          collectHeaderPayload(payload, records);
          loadedDays += 1;
        } catch {
          // Another sampled day in the same Test window can still catch it.
        }
        if (dayIndex < sampleDays.length - 1) await sleep(300);
      }
      if (loadedDays) {
        successfulResponses += 1;
      } else {
        console.warn(`ESPN cricket fixtures for ${month} unavailable.`);
      }
    }
    if (index < months.length - 1) await sleep(400);
  }
  if (!successfulResponses) throw new Error("ESPN cricket fixture API returned no data.");
  return records;
}

function espnFixtures(records) {
  const fixtures = [];
  const seen = new Set();
  for (const record of records || []) {
    const event = record?.event || record;
    const leagueName = record?.leagueName || "";
    if (!event || !event.id || seen.has(event.id)) continue;
    seen.add(event.id);
    if (!isTestEvent(event)) continue;
    const competitors = (event.competitors || []).filter((competitor) => competitor?.displayName);
    const ordered = [...competitors].sort((left, right) => competitorRank(left) - competitorRank(right));
    if (ordered.length !== 2) continue;
    const displayNames = ordered.map((competitor) => competitor.displayName);
    const teams = displayNames.map(cleanTeam);
    if (!eligible(teams)) continue;
    const start = new Date(event.date);
    if (!event.date || Number.isNaN(start.getTime())) continue;
    const notes = Array.isArray(event.notes) ? event.notes.filter((note) => note && typeof note === "object") : [];
    const women = displayNames.some((name) => isWomen(name)) ||
      isWomen(event.description || "") ||
      isWomen(leagueName) ||
      notes.some((note) => isWomen(note.text || ""));
    const completed = event.status === "post" || event.fullStatus?.type?.state === "post";
    const matchDays = parseMatchDays(
      notes.find((note) => note.type === "matchdays")?.text,
      start.getUTCFullYear(),
    );
    const days = matchDays?.length || (women ? 4 : 5);
    const startDate = matchDays?.[0] || localDatePart(event.date);
    if (!startDate) continue;
    const endDate = completed
      ? (matchDays?.[matchDays.length - 1] || localDatePart(event.endDate) || startDate)
      : "";
    const endedAt = completed ? `${endDate}T23:59:59.000Z` : "";
    const label = (event.description || "").split(",")[0].trim() || "Test";
    const seriesMatch = (event.description || "").match(/^[^,]+, (.*?) at /i);
    const series = seriesMatch?.[1] || leagueName || "";
    const scores = completed
      ? ordered
        .map((competitor) => {
          const score = cleanScore(competitor.score);
          return score ? `${cleanTeam(competitor.displayName)} ${score}` : null;
        })
        .filter(Boolean)
      : [];
    const result = completed
      ? decodeEntities(event.fullStatus?.longSummary || event.fullStatus?.summary || "")
      : "";
    const hoursOfPlay = notes.find((note) => note.type === "hoursofplay")?.text || "";
    fixtures.push({
      id: `espn-${event.id}`,
      teams,
      women,
      label,
      series,
      start: start.toISOString(),
      startDate,
      completed,
      endedAt,
      endDate,
      result,
      scores,
      days,
      venue: event.location || "TBD",
      sourceUrl: event.link || "https://www.espn.in/cricket/",
      hoursOfPlay,
    });
  }
  return fixtures;
}

export { espnFixtures };
