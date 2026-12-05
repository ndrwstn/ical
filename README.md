# ical

Personal iCalendar feeds, generated from public sources and published with
GitHub Pages.

| Feed             | URL                                                 | Source                                                           | Refresh       |
| ---------------- | --------------------------------------------------- | ---------------------------------------------------------------- | ------------- |
| UFC              | https://ndrwstn.github.io/ical/ufc.ics              | [ufc.com/events](https://www.ufc.com/events) and each event page | every 4 hours |
| ICC Test Cricket | https://ndrwstn.github.io/ical/icc-test-cricket.ics | Cricket Australia and ECB schedules                              | weekly        |
| AFLW Cats        | https://ndrwstn.github.io/ical/aflw-cats.ics        | Geelong AFLW fixture announcement                                | weekly        |
| AFL Cats         | https://ndrwstn.github.io/ical/afl-cats.ics         | [Squiggle API](https://api.squiggle.com.au/)                     | weekly        |

The landing page is https://ndrwstn.github.io/ical/.

Each feed is filtered to upcoming events (the previous 24 hours are kept so
events do not vanish during the day). Regenerated feeds are committed back to
the repository, and the `public/` directory is deployed as the Pages artifact.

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
- The ECB fixture article is season-specific: update `ECB_FIXTURE_YEAR` and
  `ECB_FIXTURE_URL` in `src/config.mjs` when new fixtures are published.
- The AFLW fixture article is season-specific as well; the parser fails loudly
  if the configured season is not present in the article.

## Deployment

Each workflow regenerates one feed, commits it with `scripts/commit-feed.sh`
(skipping timestamp-only changes), and deploys `public/` to GitHub Pages. The
workflows share a `pages` concurrency group so deployments are serialized.
