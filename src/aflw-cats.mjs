import { SEASON } from "./config.mjs";
import { fetchJson } from "./http.mjs";
import { calendarLines, eventLines, formatUtc, serialize } from "./ics.mjs";

const API_BASE = "https://aflapi.afl.com.au/afl/v2";
const COMPETITION_ID = 3;
const FIXTURE_URL = "https://www.afl.com.au/aflw/fixture";
const USER_AGENT = "ndrwstn-ical/1.0 (+https://github.com/ndrwstn/ical)";

const VENUES = new Map([
  ["Marvel Stadium", { zone: "Australia/Melbourne", address: "Marvel Stadium, 740 Bourke Street, Docklands VIC 3008, Australia" }],
  ["GMHBA Stadium", { zone: "Australia/Melbourne", address: "GMHBA Stadium, 370 Moorabool Street, South Geelong VIC 3220, Australia" }],
  ["People First Stadium", { zone: "Australia/Brisbane", address: "People First Stadium, Nerang Broadbeach Road, Carrara QLD 4211, Australia" }],
  ["Thomas Farms Oval", { zone: "Australia/Adelaide", address: "Thomas Farms Oval, 155-175 The Parade, Marden SA 5070, Australia" }],
  ["Unley Oval", { zone: "Australia/Adelaide", address: "Unley Oval, Trimmer Terrace, Unley SA 5061, Australia" }],
  ["Victoria Park", { zone: "Australia/Melbourne", address: "Victoria Park, Lulie Street, Abbotsford VIC 3067, Australia" }],
  ["IKON Park", { zone: "Australia/Melbourne", address: "IKON Park, 400 Royal Parade, Carlton North VIC 3054, Australia" }],
  ["Sullivan Logistics Stadium", { zone: "Australia/Perth", address: "Sullivan Logistics Stadium, 70 Old Perth Road, Bassendean WA 6054, Australia" }],
]);

async function fetchJsonPage(path) {
  return fetchJson(`${API_BASE}${path}`, {
    headers: { "user-agent": USER_AGENT, accept: "application/json" },
  });
}

async function fetchCollection(path, key) {
  const items = [];
  let page = 0;
  let numPages = 1;
  do {
    const separator = path.includes("?") ? "&" : "?";
    const payload = await fetchJsonPage(`${path}${separator}page=${page}`);
    items.push(...(payload?.[key] || []));
    const pages = Number(payload?.meta?.pagination?.numPages);
    numPages = Number.isFinite(pages) && pages > 0 ? pages : 1;
    page += 1;
  } while (page < numPages);
  return items;
}

async function findSeasonId(season) {
  const seasons = await fetchCollection(
    `/seasons?competitionId=${COMPETITION_ID}&pageSize=100`,
    "seasons",
  );
  const entry = seasons.find((item) => Number(item.year) === Number(season));
  if (!entry) throw new Error(`AFL API has no AFLW season for ${season}.`);
  return entry.id;
}

function isGeelong(name = "") {
  return /^Geelong(?: Cats)?$/i.test(name);
}

function parseMatches(matches) {
  const fixtures = [];
  const unknownVenues = new Set();
  for (const match of matches) {
    const home = match?.home?.team?.name;
    const away = match?.away?.team?.name;
    if (!home || !away || (!isGeelong(home) && !isGeelong(away))) continue;
    if (!match.utcStartTime) continue;
    const start = new Date(match.utcStartTime);
    if (Number.isNaN(start.getTime())) continue;
    const venue = match.venue?.name || "TBD";
    const meta = VENUES.get(venue);
    if (!meta) {
      unknownVenues.add(venue);
      continue;
    }
    const roundNumber = match.round?.roundNumber;
    const round = match.round?.name || (roundNumber !== undefined ? `Round ${roundNumber}` : "Round");
    fixtures.push({
      id: match.id,
      round,
      home: home.replace(/ Cats$/, ""),
      away: away.replace(/ Cats$/, ""),
      venue,
      ...meta,
      start,
    });
  }
  return { fixtures, unknownVenues: [...unknownVenues] };
}

function utcFromZoned(year, month, day, hour, minute, timeZone) {
  const wanted = Date.UTC(year, month - 1, day, hour, minute);
  let guess = wanted;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const parts = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(new Date(guess)).reduce((out, part) => ({ ...out, [part.type]: part.value }), {});
    const actual = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute));
    guess += wanted - actual;
  }
  return new Date(guess);
}

function event({ uid, stamp, start, end, title, location, description, status = "CONFIRMED" }) {
  return eventLines({
    uid: `${uid}@ical.ndrwstn.github.io`,
    stamp,
    start,
    end,
    summary: title,
    location,
    description,
    url: FIXTURE_URL,
    status,
  });
}

export async function buildAflwCatsCalendar({ season = SEASON, now = new Date() } = {}) {
  const seasonId = await findSeasonId(season);
  const matches = await fetchCollection(
    `/matches?competitionId=${COMPETITION_ID}&seasonId=${seasonId}&pageSize=200`,
    "matches",
  );
  const { fixtures, unknownVenues } = parseMatches(matches);
  if (unknownVenues.length) {
    console.warn(`AFLW fixture venues missing from the address list (matches skipped): ${unknownVenues.join(", ")}`);
  }
  if (fixtures.length < 10) throw new Error(`AFL API returned only ${fixtures.length} Geelong AFLW matches for ${season}; refusing to publish an incomplete calendar.`);
  const stamp = formatUtc(now);
  const cutoff = now.getTime() - 24 * 60 * 60 * 1000;
  const entries = fixtures.filter((fixture) => fixture.start.getTime() >= cutoff).map((fixture) => event({
    uid: `aflw-cats-${season}-m${fixture.id}`, stamp, start: fixture.start, end: new Date(fixture.start.getTime() + 3 * 60 * 60 * 1000),
    title: `AFLW: ${fixture.home} v. ${fixture.away} — ${fixture.round}`, location: fixture.address,
    description: [`Official fixture: ${fixture.home} v. ${fixture.away}`, `Venue: ${fixture.venue}`, `Local time zone: ${fixture.zone}`, `Source: ${FIXTURE_URL}`].join("\n"),
  }));
  const finalsStart = utcFromZoned(season, 11, 7, 12, 0, "Australia/Melbourne");
  if (finalsStart.getTime() >= cutoff) {
    entries.push(event({ uid: `aflw-cats-${season}-finals-tba`, stamp, start: finalsStart, end: new Date(finalsStart.getTime() + 60 * 60 * 1000), title: "AFLW Grand Final — TBA", location: "TBA", description: "Placeholder only; it is not a confirmed match.", status: "TENTATIVE" }));
  }
  return serialize(calendarLines({ prodid: "-//ndrwstn//AFLW Cats//EN", name: "AFLW Cats", events: entries }));
}
