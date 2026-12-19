export const INTERNATIONAL_TEAMS = new Set([
  "Afghanistan", "Australia", "Bangladesh", "England", "India", "Ireland",
  "New Zealand", "Pakistan", "South Africa", "Sri Lanka", "West Indies", "Zimbabwe",
]);

export function cleanTeam(value = "") {
  return String(value).replace(/\s+(Men|Women|W)$/i, "").trim();
}

export function isWomen(value = "") {
  return /\bwomen\b|\bwhite ferns\b/i.test(value);
}

export function eligible(teams) {
  const normalized = teams.map(cleanTeam);
  return normalized.length === 2 && normalized.every((team) => INTERNATIONAL_TEAMS.has(team));
}
