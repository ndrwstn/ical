import { SEASON } from "./config.mjs";
import { fetchJson } from "./http.mjs";
import { calendarLines, eventLines, formatUtc, serialize } from "./ics.mjs";

const API = "https://api.squiggle.com.au/?q=";
const VENUES = new Map([
  ["GMHBA Stadium", "GMHBA Stadium, 370 Moorabool Street, South Geelong VIC 3220, Australia"],
  ["Kardinia Park", "GMHBA Stadium, 370 Moorabool Street, South Geelong VIC 3220, Australia"],
  ["M.C.G.", "Melbourne Cricket Ground, Brunton Avenue, Richmond VIC 3002, Australia"],
  ["S.C.G.", "Sydney Cricket Ground, Moore Park Road, Moore Park NSW 2021, Australia"],
  ["MCG", "Melbourne Cricket Ground, Brunton Avenue, Richmond VIC 3002, Australia"],
  ["Marvel Stadium", "Marvel Stadium, 740 Bourke Street, Docklands VIC 3008, Australia"],
  ["Docklands", "Marvel Stadium, 740 Bourke Street, Docklands VIC 3008, Australia"],
  ["Adelaide Oval", "Adelaide Oval, War Memorial Drive, North Adelaide SA 5006, Australia"],
  ["People First Stadium", "People First Stadium, Nerang Broadbeach Road, Carrara QLD 4211, Australia"],
  ["Carrara", "People First Stadium, Nerang Broadbeach Road, Carrara QLD 4211, Australia"],
  ["Gabba", "The Gabba, Vulture Street, Woolloongabba QLD 4102, Australia"],
  ["SCG", "Sydney Cricket Ground, Moore Park Road, Moore Park NSW 2021, Australia"],
  ["Sydney Cricket Ground", "Sydney Cricket Ground, Moore Park Road, Moore Park NSW 2021, Australia"],
  ["Optus Stadium", "Optus Stadium, 333 Victoria Park Drive, Burswood WA 6100, Australia"],
  ["Perth Stadium", "Optus Stadium, 333 Victoria Park Drive, Burswood WA 6100, Australia"],
  ["Sydney Showground", "GIANTS Stadium, 1 Olympic Boulevard, Sydney Olympic Park NSW 2127, Australia"],
  ["UTAS Stadium", "UTAS Stadium, 27 Invermay Road, Launceston TAS 7248, Australia"],
  ["North Hobart Oval", "North Hobart Oval, 2 Davies Avenue, North Hobart TAS 7000, Australia"],
  ["Heritage Bank Stadium", "Heritage Bank Stadium, Nerang Broadbeach Road, Carrara QLD 4211, Australia"],
  ["Mars Stadium", "Mars Stadium, Creswick Road, Ballarat VIC 3350, Australia"],
  ["Norwood Oval", "Norwood Oval, 4 Woods Street, Norwood SA 5067, Australia"],
  ["TIO Stadium", "TIO Stadium, 70 Abala Road, Marrara NT 0812, Australia"],
  ["Blundstone Arena", "Blundstone Arena, 15 Derwent Street, Bellerive TAS 7018, Australia"],
]);

async function get(query) {
  return fetchJson(API + query, { headers: { "user-agent": "ndrwstn-ical/1.0 (https://github.com/ndrwstn/ical)" } });
}
function matchDate(game) { return new Date(`${game.date.replace(" ", "T")}${game.tz || "Z"}`); }
function roundLabel(game) {
  const finals = { 2: "Elimination Final", 3: "Qualifying Final", 4: "Semi-Final", 5: "Preliminary Final", 6: "Grand Final", 7: "Wildcard Final" };
  return finals[Number(game.is_final)] || `Round ${game.round}`;
}
function event({ uid, season, stamp, start, end, title, location, description, status = "CONFIRMED" }) {
  return eventLines({
    uid: `${uid}@ical.ndrwstn.github.io`,
    stamp,
    start,
    end,
    summary: title,
    location,
    description,
    url: `${API}games;year=${season}`,
    status,
  });
}
export async function buildAflCatsCalendar({ season = SEASON, now = new Date() } = {}) {
  const [teamsPayload, gamesPayload] = await Promise.all([get(`teams;year=${season}`), get(`games;year=${season}`)]);
  const teams = new Map((teamsPayload.teams || []).map((team) => [Number(team.id), team.name]));
  const geelongId = [...teams.entries()].find(([, name]) => /^(Geelong|Geelong Cats)$/i.test(name))?.[0];
  if (!geelongId) throw new Error("Geelong was absent from Squiggle's current teams data.");
  const games = (gamesPayload.games || []).filter((game) => Number(game.hteamid) === geelongId || Number(game.ateamid) === geelongId)
    .filter((game) => game.date && game.hteam && game.ateam)
    .sort((a, b) => matchDate(a) - matchDate(b));
  if (games.length < 20) throw new Error(`Squiggle returned only ${games.length} Geelong games; refusing to publish an incomplete calendar.`);
  const stamp = formatUtc(now);
  const cutoff = now.getTime() - 24 * 60 * 60 * 1000;
  const entries = games.filter((game) => matchDate(game).getTime() >= cutoff).map((game) => {
    const home = game.hteam;
    const away = game.ateam;
    const title = `AFL: ${home} v. ${away} — ${roundLabel(game)}`;
    const venue = VENUES.get(game.venue) || game.venue || "TBD";
    const start = matchDate(game);
    return event({ uid: `afl-cats-${game.id}`, season, stamp, start, end: new Date(start.getTime() + 3 * 60 * 60 * 1000), title, location: venue, description: [`Fixture: ${home} v. ${away}`, `Venue: ${game.venue || "TBD"}`, `Source: ${API}games;year=${season}`].join("\n") });
  });
  const geelongFinalLoss = games.some((game) => Number(game.is_final) > 1 && Number(game.complete) === 100 && Number(game.winnerteamid) && Number(game.winnerteamid) !== geelongId);
  const grandFinalExists = games.some((game) => Number(game.is_grand_final) === 1);
  if (!geelongFinalLoss && !grandFinalExists) {
    const placeholderStart = new Date(Date.UTC(season, 8, 26, 4, 30));
    if (placeholderStart.getTime() >= cutoff) {
      entries.push(event({ uid: `afl-cats-${season}-grand-final-tba`, season, stamp, start: placeholderStart, end: new Date(placeholderStart.getTime() + 60 * 60 * 1000), title: "AFL Geelong Grand Final — TBA", location: "TBA", description: "Placeholder only; it is not a confirmed match.", status: "TENTATIVE" }));
    }
  }
  return serialize(calendarLines({ prodid: "-//ndrwstn//AFL Cats//EN", name: "AFL Cats", events: entries }));
}