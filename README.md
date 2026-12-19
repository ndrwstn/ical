# ical

Personal iCalendar feeds, generated from public sources and published with
GitHub Pages.

| Feed             | URL                                                 | Source                                                           | Refresh |
| ---------------- | --------------------------------------------------- | ---------------------------------------------------------------- | ------- |
| UFC              | https://ndrwstn.github.io/ical/ufc.ics              | [ufc.com/events](https://www.ufc.com/events) and each event page | daily   |
| ICC Test Cricket | https://ndrwstn.github.io/ical/icc-test-cricket.ics | Cricket Australia, ECB and ESPN schedules                        | daily   |
| AFLW Cats        | https://ndrwstn.github.io/ical/aflw-cats.ics        | AFL fixture API                                                  | weekly  |
| AFL Cats         | https://ndrwstn.github.io/ical/afl-cats.ics         | [Squiggle API](https://api.squiggle.com.au/)                     | weekly  |

The landing page is https://ndrwstn.github.io/ical/.

Each feed is filtered to upcoming events (the previous 24 hours are kept so
events do not vanish during the day). Completed Test matches are replaced by a
single all-day result event across the days actually played, carrying the result
and innings scores for 60 days. Regenerated feeds are committed back to the
repository, and the `public/` directory is deployed as the Pages artifact.

## Local development

The repository has a Nix flake with Node.js 24:

```sh
nix develop            # or: direnv allow
npm test               # parser, HTTP, and iCalendar tests (no network)
npm run generate:ufc   # all generators write into public/
```

`npm run generate:*` hits the live sources and rewrites the corresponding
`public/*.ics` file. Do not run them in a dirty tree unless you intend to
regenerate the committed feed.

## Seasons

- `SEASON` (environment) overrides the AFL/AFLW season. By default it is the
  current year in `Australia/Melbourne`.
- AFL/AFLW feeds are empty outside their season rather than carrying a stale
  season or an expired placeholder.
- Scheduled AFL/AFLW updates are gated to their seasons in
  `Australia/Melbourne`: AFL runs March–October, AFLW runs August–December.
  Manual `workflow_dispatch` runs bypass the gate.
- AFLW fixtures come from the AFL API for `SEASON`, and ECB Tests come from
  ECB's public Pulselive fixture feed over a rolling 18-month window; neither
  needs a yearly config update.
- The ICC feed merges Cricket Australia, ECB/Pulselive and ESPN schedules.
  ESPN supplies all other international Tests (including Pakistan, West Indies,
  Sri Lanka, Zimbabwe and Afghanistan) as well as recent results. A failure in
  one source is logged and the remaining sources still publish.

## Deployment

Each workflow regenerates one feed, commits it with `scripts/commit-feed.sh`
(skipping timestamp-only changes), and deploys `public/` to GitHub Pages via a
shared action that retries transient Pages artifact errors. The workflows share
a `pages` concurrency group so deployments are serialized.
