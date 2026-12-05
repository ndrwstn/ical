// Season/date configuration shared by the AFL and cricket generators.
//
// Seasons follow the Australian calendar year. `SEASON` can be overridden with
// the SEASON environment variable (useful for generating a specific season by
// hand); otherwise it is the current year in Australia/Melbourne.

const AUSTRALIA_TIME_ZONE = "Australia/Melbourne";

export function currentSeasonYear(now = new Date(), timeZone = AUSTRALIA_TIME_ZONE) {
  return Number(
    new Intl.DateTimeFormat("en-AU", { timeZone, year: "numeric" }).format(now),
  );
}

const override = Number(process.env.SEASON);
export const SEASON =
  Number.isInteger(override) && override > 2000 ? override : currentSeasonYear();

/** ECB publishes the upcoming season's fixtures on one news article. */
export const ECB_FIXTURE_YEAR = 2027;
export const ECB_FIXTURE_URL = "https://www.ecb.co.uk/news/4539854";
