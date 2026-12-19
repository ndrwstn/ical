import { cleanTeam, eligible, isWomen } from "./cricket-common.mjs";
import { espnFixtures, fetchEspnFixtureRecords } from "./espn-cricket.mjs";
import { fetchJson, fetchText } from "./http.mjs";
import { calendarLines, eventLines, formatUtc, serialize } from "./ics.mjs";

const CA_HOME = "https://www.cricket.com.au/";
const ECB_FIXTURES_API = "https://cdp.platform.pulselive.com/fixtures";
const ECB_MEN_FIXTURES_URL = "https://www.ecb.co.uk/england/men/fixtures";
const ECB_WOMEN_FIXTURES_URL = "https://www.ecb.co.uk/england/women/fixtures";
const USER_AGENT = "ndrwstn-ical/1.0 (+https://github.com/ndrwstn/ical)";

const DAY_MS = 24 * 60 * 60 * 1000;
const RECENT_WINDOW_MS = DAY_MS;
const RESULT_RETENTION_MS = 60 * DAY_MS;
const ECB_LOOKBACK_MS = 75 * DAY_MS;

const VENUE_ADDRESSES = new Map([
  ["Kingsmead, Durban", "Kingsmead Cricket Ground, 2 Kingsmead Way, Stamford Hill, Durban 4001, South Africa"],
  ["St George's Park, Gqeberha", "St George's Park Cricket Ground, Park Drive, Gqeberha 6001, South Africa"],
  ["Newlands Cricket Ground, Cape Town", "Newlands Cricket Ground, 146 Campground Road, Newlands, Cape Town 7780, South Africa"],
  ["Perth Stadium, Perth", "Perth Stadium, 333 Victoria Park Drive, Burswood WA 6100, Australia"],
  ["Adelaide Oval, Adelaide", "Adelaide Oval, War Memorial Drive, North Adelaide SA 5006, Australia"],
  ["MCG, Melbourne", "Melbourne Cricket Ground, Brunton Avenue, Richmond VIC 3002, Australia"],
  ["SCG, Sydney", "Sydney Cricket Ground, Moore Park Road, Moore Park NSW 2021, Australia"],
  ["Lord’s, London", "Lord's Cricket Ground, St John's Wood Road, London NW8 8QN, United Kingdom"],
  ["Trent Bridge, Nottingham", "Trent Bridge Cricket Ground, Bridgford Road, West Bridgford, Nottingham NG2 6AG, United Kingdom"],
  ["Headingley, Leeds", "Headingley Cricket Ground, St Michael's Lane, Headingley, Leeds LS6 3BR, United Kingdom"],
  ["Edgbaston, Birmingham", "Edgbaston Stadium, Edgbaston Road, Birmingham B5 7QU, United Kingdom"],
  ["Utilita Bowl, Southampton", "Utilita Bowl, Botley Road, West End, Southampton SO30 3XH, United Kingdom"],
  ["Kia Oval, London", "The Kia Oval, Kennington Oval, London SE11 5SS, United Kingdom"],
]);

// Pulselive venue IDs are more stable than sponsor-dependent venue names.
const ECB_VENUE_ADDRESSES = new Map([
  [8, "Melbourne Cricket Ground, Brunton Avenue, Richmond VIC 3002, Australia"],
  [15, "Edgbaston Stadium, Edgbaston Road, Birmingham B5 7QU, United Kingdom"],
  [17, "The Kia Oval, Kennington Oval, London SE11 5SS, United Kingdom"],
  [18, "Lord's Cricket Ground, St John's Wood Road, London NW8 8QN, United Kingdom"],
  [19, "Utilita Bowl, Botley Road, West End, Southampton SO30 3XH, United Kingdom"],
  [20, "Headingley Cricket Ground, St Michael's Lane, Headingley, Leeds LS6 3BR, United Kingdom"],
  [22, "Trent Bridge Cricket Ground, Bridgford Road, West Bridgford, Nottingham NG2 6AG, United Kingdom"],
  [35, "SuperSport Park, 1 South Street, Centurion 0046, South Africa"],
  [38, "The Wanderers Stadium, Corlett Drive, Illovo, Johannesburg 2196, South Africa"],
  [39, "Newlands Cricket Ground, 146 Campground Road, Newlands, Cape Town 7780, South Africa"],
  [67, "Shere Bangla National Stadium, Mirpur, Dhaka 1216, Bangladesh"],
  [224, "Sylhet International Cricket Stadium, Sylhet 3100, Bangladesh"],
]);

function decodeUnicodeEscapes(value = "") {
  // Some board fixture payloads double-escape Unicode (for example, \\u2019).
  // Decode it before using venue names as map keys or calendar text.
  return String(value)
    .replace(/\\+u\{([0-9a-f]{1,6})\}/gi, (_, hex) => String.fromCodePoint(Number.parseInt(hex, 16)))
    .replace(/\\+u([0-9a-f]{4})/gi, (_, hex) => String.fromCharCode(Number.parseInt(hex, 16)))
    .replace(/\\+x([0-9a-f]{2})/gi, (_, hex) => String.fromCharCode(Number.parseInt(hex, 16)));
}

function venueAddress(venue = "") {
  const cleanVenue = decodeUnicodeEscapes(venue);
  return VENUE_ADDRESSES.get(cleanVenue) || cleanVenue;
}

function ecbVenueAddress(venue = {}) {
  const address = ECB_VENUE_ADDRESSES.get(Number(venue.id));
  if (address) return address;
  return [venue.fullName || venue.shortName, venue.city, venue.country].filter(Boolean).join(", ") || "TBD";
}

function formatScore(runs, wickets, declared = false) {
  const value = runs ?? 0;
  const lost = Number(wickets) || 0;
  const allOut = lost >= 10;
  if (declared) return allOut ? `${value}d` : `${value}/${lost}d`;
  return allOut ? `${value}` : `${value}/${lost}`;
}

function localDatePart(value) {
  if (typeof value === "string") {
    const match = value.match(/^(\d{4}-\d{2}-\d{2})T/);
    if (match) return match[1];
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString().slice(0, 10);
}

function zonedDatePart(value, timeZone) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return localDatePart(value);
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(date).reduce((out, part) => ({ ...out, [part.type]: part.value }), {});
    return `${parts.year}-${parts.month}-${parts.day}`;
  } catch {
    return localDatePart(value);
  }
}

function nextDateString(dateString) {
  const time = Date.parse(`${dateString}T00:00:00Z`);
  if (Number.isNaN(time)) return dateString;
  return new Date(time + DAY_MS).toISOString().slice(0, 10);
}

function caTimeZone(venue = {}) {
  const text = `${venue.name || ""} ${venue.location || ""}`.toLowerCase();
  if (/adelaide/.test(text)) return "Australia/Adelaide";
  if (/perth/.test(text)) return "Australia/Perth";
  if (/brisbane|gold coast|carrara/.test(text)) return "Australia/Brisbane";
  if (/darwin/.test(text)) return "Australia/Darwin";
  if (/hobart|bellerive/.test(text)) return "Australia/Hobart";
  if (/sydney/.test(text)) return "Australia/Sydney";
  return "Australia/Melbourne";
}

async function fetchHtml(url) {
  return fetchText(url, { headers: { "user-agent": USER_AGENT } });
}

function caFixtureData(html) {
  const match = html.match(/window\.FIXTURES_DATA\s*=\s*JSON\.parse\('([\s\S]*?)'\);/);
  if (!match) return [];
  // The payload is a JavaScript single-quoted string containing JSON.
  // Quote escapes protect that outer string; unicode escapes still belong to
  // the JSON payload and are deliberately left for JSON.parse to handle.
  return JSON.parse(match[1].replace(/\\'/g, "'").replace(/\\"/g, '"'));
}

function caSeriesUrls(homepage) {
  const urls = new Set();
  for (const match of homepage.matchAll(/href="([^"?#]*\/matches\/series\/[^"?#]+)"/gi)) {
    const url = new URL(match[1], CA_HOME).toString();
    if (/test|anniversary/i.test(url)) urls.add(url);
  }
  return [...urls];
}

function caScores(fixture, rawTeams) {
  const teamNames = new Map();
  if (fixture.homeTeam?.id !== undefined) teamNames.set(fixture.homeTeam.id, cleanTeam(fixture.homeTeam.name || ""));
  if (fixture.awayTeam?.id !== undefined) teamNames.set(fixture.awayTeam.id, cleanTeam(fixture.awayTeam.name || ""));
  const byTeam = new Map();
  for (const inning of fixture.innings || []) {
    const team = teamNames.get(inning.battingTeamId);
    if (!team || inning.runsScored === undefined) continue;
    if (!byTeam.has(team)) byTeam.set(team, []);
    byTeam.get(team).push({
      order: Number(inning.inningNumber) || 0,
      text: formatScore(inning.runsScored, inning.numberOfWicketsFallen, inning.isDeclared),
    });
  }
  return rawTeams.map(cleanTeam).map((team) => {
    const innings = (byTeam.get(team) || []).sort((left, right) => left.order - right.order);
    return innings.length ? `${team} ${innings.map((inning) => inning.text).join(" & ")}` : null;
  }).filter(Boolean);
}

function caFixtures(fixtures, sourceUrl) {
  return fixtures
    .filter((fixture) => fixture?.gameType === "Test")
    .map((fixture) => {
      const teams = [fixture.homeTeam?.name, fixture.awayTeam?.name].filter(Boolean);
      const completed = Boolean(fixture.isCompleted);
      const zone = caTimeZone(fixture.venue);
      return {
        id: `ca-${fixture.id}`,
        teams: teams.map(cleanTeam),
        women: Boolean(fixture.isWomensMatch) || isWomen(`${fixture.competition?.name} ${teams.join(" ")}`),
        label: fixture.name || "Test",
        series: fixture.competition?.name || "",
        start: fixture.startDateTime,
        startDate: zonedDatePart(fixture.startDateTime, zone),
        completed,
        endedAt: completed ? fixture.endDateTime : "",
        endDate: completed ? zonedDatePart(fixture.endDateTime, zone) : "",
        result: completed ? (fixture.resultText || fixture.gameStatus || "") : "",
        scores: completed ? caScores(fixture, teams) : [],
        days: Number(fixture.numberOfDays) || (fixture.isWomensMatch ? 4 : 5),
        venue: venueAddress([fixture.venue?.name, fixture.venue?.location].filter(Boolean).join(", ")),
        sourceUrl,
      };
    })
    .filter((fixture) => eligible(fixture.teams));
}

function isoDate(date) {
  return date.toISOString().slice(0, 10);
}

async function fetchEcbFixtureRecords(now) {
  const start = new Date(now.getTime() - ECB_LOOKBACK_MS);
  const end = new Date(now.getTime());
  end.setUTCMonth(end.getUTCMonth() + 18);
  const params = new URLSearchParams({
    startDate: isoDate(start),
    endDate: isoDate(end),
    pageSize: "1000",
    sort: "asc",
  });
  const records = [];
  let page = 0;
  let numPages = 1;
  do {
    params.set("page", String(page));
    const payload = await fetchJson(`${ECB_FIXTURES_API}?${params}`, {
      headers: {
        "user-agent": USER_AGENT,
        accept: "application/json",
        account: "ecb",
      },
    });
    records.push(...(payload?.content || []));
    const pages = Number(payload?.pageInfo?.numPages);
    numPages = Number.isFinite(pages) && pages > 0 ? pages : 1;
    page += 1;
  } while (page < numPages);
  return records;
}

function ecbScores(entry, sides) {
  return sides.map(({ team, innings }) => {
    const name = cleanTeam(team.fullName || "");
    const values = (innings || [])
      .filter((inning) => inning && inning.runs !== undefined)
      .sort((left, right) => Number(left.inningsNumber) - Number(right.inningsNumber))
      .map((inning) => formatScore(inning.runs, inning.wkts, inning.declared));
    return values.length ? `${name} ${values.join(" & ")}` : null;
  }).filter(Boolean);
}

function ecbFixtures(records) {
  const fixtures = [];
  for (const record of records) {
    const entry = record?.scheduleEntry;
    if (!entry || entry.matchType !== "TEST") continue;
    const teamA = entry.team1?.team;
    const teamB = entry.team2?.team;
    if (!teamA || !teamB) continue;
    const teams = [teamA.fullName, teamB.fullName].map((team) => cleanTeam(team || ""));
    if (!eligible(teams)) continue;
    const start = new Date(entry.matchDate);
    if (!entry.matchDate || Number.isNaN(start.getTime())) continue;
    const women = String(teamA.type).toUpperCase() === "WOMEN" ||
      String(teamB.type).toUpperCase() === "WOMEN" ||
      isWomen(`${teamA.fullName} ${teamB.fullName}`);
    const completed = entry.matchState === "C";
    const sides = [
      { team: teamA, innings: entry.team1?.innings },
      { team: teamB, innings: entry.team2?.innings },
    ];
    const label = (entry.description || "Test").replace(/\s+match$/i, "");
    const sourceUrl = women ? ECB_WOMEN_FIXTURES_URL : ECB_MEN_FIXTURES_URL;
    const matchId = entry.matchId?.id ?? record.id ?? `${teams.join("-")}-${start.toISOString()}`;
    const startDate = localDatePart(entry.matchDate || record.timestamp);
    fixtures.push({
      id: `ecb-${matchId}`,
      teams,
      women,
      label,
      series: record.tournamentLabel || record.tournamentId?.name || "",
      start: start.toISOString(),
      startDate,
      completed,
      endedAt: completed ? (record.endTimestamp || "") : "",
      endDate: completed ? (localDatePart(record.endTimestamp) || startDate) : "",
      result: completed ? (entry.matchStatus?.text || "") : "",
      scores: completed ? ecbScores(entry, sides) : [],
      days: women ? 4 : 5,
      venue: ecbVenueAddress(entry.venue),
      sourceUrl,
    });
  }
  return fixtures;
}

function dedupe(fixtures) {
  const byKey = new Map();
  for (const fixture of fixtures) {
    const key = `${fixture.teams.map(cleanTeam).sort().join("|")}|${fixture.startDate || localDatePart(fixture.start)}|${fixture.women}`;
    if (!byKey.has(key)) byKey.set(key, fixture);
  }
  return [...byKey.values()].sort((a, b) => new Date(a.start) - new Date(b.start));
}

function fixtureEndTime(fixture) {
  if (fixture.completed) {
    const ended = fixture.endedAt ? new Date(fixture.endedAt) : null;
    if (ended && !Number.isNaN(ended.getTime())) return ended.getTime();
    const date = fixture.endDate || fixture.startDate || localDatePart(fixture.start);
    return date ? Date.parse(`${date}T23:59:59Z`) : NaN;
  }
  const start = new Date(fixture.start).getTime();
  if (Number.isNaN(start)) return NaN;
  return start + (Math.max(1, fixture.days || 1) - 1) * DAY_MS;
}

function isFixtureVisible(fixture, now) {
  const last = fixtureEndTime(fixture);
  if (!Number.isFinite(last)) return false;
  if (fixture.completed) return last >= now.getTime() - RESULT_RETENTION_MS;
  return last >= now.getTime() - RECENT_WINDOW_MS;
}

function buildCalendar(fixtures, now = new Date()) {
  const stamp = formatUtc(now);
  const cutoff = now.getTime() - RECENT_WINDOW_MS;
  const resultCutoff = now.getTime() - RESULT_RETENTION_MS;
  const events = [];
  for (const fixture of fixtures) {
    if (fixture.completed) {
      const endedMs = fixtureEndTime(fixture);
      if (!Number.isFinite(endedMs) || endedMs < resultCutoff) continue;
      const startDate = fixture.startDate || localDatePart(fixture.start);
      if (!startDate) continue;
      const endDate = fixture.endDate || localDatePart(fixture.endedAt) || startDate;
      const safeEnd = endDate >= startDate ? endDate : startDate;
      const title = `${fixture.women ? "Women’s " : ""}${fixture.teams[0]} v. ${fixture.teams[1]} — ${fixture.label} (final)`;
      const description = [
        fixture.result && `Result: ${fixture.result}`,
        fixture.scores?.length && `Scores: ${fixture.scores.join("; ")}`,
        fixture.series && `Series: ${fixture.series}`,
        `Source: ${fixture.sourceUrl}`,
      ].filter(Boolean).join("\n");
      events.push(eventLines({
        uid: `${fixture.id}-result@ical.ndrwstn.github.io`,
        stamp,
        start: startDate,
        end: nextDateString(safeEnd),
        allDay: true,
        summary: title,
        location: fixture.venue || "TBD",
        description,
        url: fixture.sourceUrl,
        alarm: false,
      }));
      continue;
    }
    const start = new Date(fixture.start);
    if (Number.isNaN(start.getTime())) continue;
    for (let day = 1; day <= fixture.days; day += 1) {
      const dayStart = new Date(start.getTime() + (day - 1) * DAY_MS);
      if (dayStart.getTime() < cutoff) continue;
      const dayEnd = new Date(dayStart.getTime() + 7 * 60 * 60 * 1000);
      const title = `${fixture.women ? "Women’s " : ""}${fixture.teams[0]} v. ${fixture.teams[1]} — ${fixture.label} — Day ${day}`;
      const description = [
        fixture.series && `Series: ${fixture.series}`,
        "Scheduled day estimate; actual play may change due to weather, light, or match conditions.",
        "Times use the board's scheduled match start where provided.",
        fixture.hoursOfPlay && `Hours of play: ${fixture.hoursOfPlay}`,
        `Source: ${fixture.sourceUrl}`,
      ].filter(Boolean).join("\n");
      events.push(eventLines({
        uid: `${fixture.id}-day-${day}@ical.ndrwstn.github.io`,
        stamp,
        start: dayStart,
        end: dayEnd,
        summary: title,
        location: fixture.venue || "TBD",
        description,
        url: fixture.sourceUrl,
      }));
    }
  }
  return serialize(calendarLines({ prodid: "-//ndrwstn//ICC Test Cricket//EN", name: "ICC Test Cricket", events }));
}

async function loadCaFixtures() {
  const caHome = await fetchHtml(CA_HOME);
  const caUrls = caSeriesUrls(caHome);
  if (!caUrls.length) throw new Error("Cricket Australia no longer exposed Test series links on its public schedule page.");
  const caPages = await Promise.all(caUrls.map(async (url) => ({ url, html: await fetchHtml(url) })));
  return caPages.flatMap(({ url, html }) => caFixtures(caFixtureData(html), url));
}

async function loadEcbFixtures(now) {
  return ecbFixtures(await fetchEcbFixtureRecords(now));
}

async function loadEspnFixtures(now) {
  return espnFixtures(await fetchEspnFixtureRecords({ now }));
}

export async function buildIccTestCricketCalendar({ now = new Date() } = {}) {
  const sources = [
    { name: "Cricket Australia", load: () => loadCaFixtures() },
    { name: "ECB", load: () => loadEcbFixtures(now) },
    { name: "ESPN", load: () => loadEspnFixtures(now) },
  ];
  const results = await Promise.allSettled(sources.map((source) => source.load()));
  const collected = results.map((result, index) => {
    if (result.status === "fulfilled") return result.value;
    const reason = result.reason?.message || String(result.reason);
    console.warn(`ICC source ${sources[index].name} failed: ${reason}`);
    return [];
  });
  const [ca, ecb, espn] = collected;
  const fixtures = dedupe([...ca, ...ecb, ...espn]).filter((fixture) => isFixtureVisible(fixture, now));
  console.log(`ICC sources: Cricket Australia ${ca.length} Tests; ECB ${ecb.length} Tests; ESPN ${espn.length} Tests; ${fixtures.length} selected.`);
  if (!fixtures.length) throw new Error("All ICC Test sources failed or produced no upcoming eligible Tests; refusing to overwrite the existing calendar.");
  return { calendar: buildCalendar(fixtures, now), fixtures };
}

export { buildCalendar, caFixtures, dedupe, ecbFixtures };
