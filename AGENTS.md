# Agent notes

Read the README first, it explains how everything works. This file is extra context for working on the code: where things stand, what hasn't been verified, the decisions behind the design and the gotchas.

## Status

Parity 3.0 is a rewrite of [parity-server](https://github.com/kevinhughes27/parity-server) (v2: Python/FastAPI + SQLite on EC2, an Android app) as a Cloudflare Worker with a Durable Object per league. It was built on the `v3` branch of parity-server and now lives in this repo. Its history starts with a baseline commit of v2 at `20ee02d`, followed by the v3 development commits.

It is deployed and has been in use for the current league for several weeks, with the v2 database imported. Production runs at https://parity.kevinhughes27.workers.dev. https://parity.ocua.ca redirects there: it is in OCUA's Cloudflare account and can't point at this Worker across accounts.

Done and verified:

- Stats and salaries ported to TypeScript (`shared/stats.ts`). They match v2's snapshots and v2's stats table for all 996 games.
- The Worker API, league Durable Object, Zuluru scraper (league and division pages), dev league and the v2 import script.
- v2's e2e stat keeper tests ported to Playwright (`e2e/`), all 21 passing.
- The README covers development, deploying, importing and forking.
- Production: deploy, v2 import, stat keeper uploads and the Zuluru sync have all been run for real.

Follow ups:

- The v2 import script stays (renamed from `seed.ts` to `scripts/import_v2.ts`), for forks importing their own v2 database.
- Sub genders aren't uploaded by the stat keeper (rosters are just names), see the `custom substitutes` e2e test.
- Live games: the API accepts `"status": "live"` and keeps live games out of stats but the stat keeper doesn't send it. This is left for later.
- Ratio warnings in the stat keeper are disabled (commented cases in `e2e/rules.spec.ts`).

## Decisions

- **One Durable Object per league, named by the league id** (`worker/index.ts` `leagueObject`). Leagues never read each other. Another organization forks and deploys their own rather than sharing a deployment. League ids are permanent.
- **`shared/leagues.json` is the registry**, bundled into the app and the Worker. The first entry is the current league. `zuluru` is the url of the Zuluru page listing the teams, a league or a division page (OCUA sets seasons up both ways).
- **No stats table.** A game is stored as one JSON doc (`games.doc`), stats are computed on read and cached in memory until the next write.
- **Game ids are strings.** v2 games keep their numeric ids ("123"), new games get a uuid from the stat keeper. `PUT /api/:league/games/:id` is idempotent: identical re-uploads succeed, a changed upload of a final game is a 409 (admins edit with POST).
- **The Zuluru sync only touches the current league** and stops a week after its last scheduled game, so finished seasons keep their rosters.
- **Dev league** (id 0, `worker/dev.ts`): only in development, seeds itself, is the current league. Real leagues are read only in dev: only GETs are proxied to production (the development branch in `worker/index.ts`), writes stay local. `PRODUCTION` is the workers.dev deployment. Tests (vitest) also run in development mode so they use it.
- **Kept v2's API shapes** so the React app barely changed. v2 quirks kept on purpose: Python's round half to even (`pyRound`), stat values v1/v2, salary calcs.
- **No ESLint.** `tsc` checks unused locals/params. Prettier config lives in `package.json`, vitest config in `vite.config.ts`.

## Working on it

- Run `yarn type-check && yarn format:check && yarn test && yarn e2e` before committing.
- Never write to production. Dev mode can only read it. `scripts/import_v2.ts` writes wherever `--to` points.
- `v2.sqlite` (git ignored, a copy of v2's database) is what `yarn import_v2 --from v2.sqlite` imports.
- Style: small, plain code with comments that explain why. The README is hand written, no hard wrapped lines, and it's fine for it to explain Cloudflare concepts for newcomers.
- The SQL schema (`SCHEMA` in `worker/league.ts`) is append only, each entry runs once per Durable Object. `migrations` in `wrangler.jsonc` is for Durable Object classes, not tables.

## Gotchas

- `parity.ocua.ca` redirects to `https://parity.kevinhughes27.workers.dev`; it can't CNAME to the Worker because the domains are in different Cloudflare accounts. Use the workers.dev URL for API calls and curl (`curl` doesn't follow redirects by default).
- JSON imports need `with { type: 'json' }`. Playwright runs tests as native Node ESM.
- `shared/leagues.ts` uses `import.meta.env?.DEV` (optional) because Node (e2e, scripts) has no `import.meta.env`. Worker code uses `import.meta.env.DEV` so vite can drop dev code from production builds; check `dist/` if you touch it.
- The Cloudflare vite plugin handles requests before vite's `server.proxy`, which is why dev reads from production in the Worker (`worker/dev.ts`) and not in vite config.
- The root `cloudflare()` vite plugin is disabled under vitest (`!process.env.VITEST`), the worker test project uses `cloudflareTest()` instead.
- e2e tests share one league so they run one at a time. The e2e server is a production build with in memory storage (`E2E=1` sets `persistState: false`) on port 5174. `scripts/e2e.ts` reuses `yarn dev` when it is running (the tests then target the dev league, `E2E_DEV`), otherwise it builds the app up front (`E2E_BUILT`) so the build output is visible — Playwright hides the webServer's output.
- Wrangler reads secrets from `.dev.vars` if it exists and only then falls back to `process.env`. CI writes a `.dev.vars`.
- `secrets.required` means a brand new Worker must be created with `yarn deploy --secrets-file prod.secrets`; `wrangler secret put` only works after the Worker exists. Later deploys keep existing secrets even without the file (`keepSecrets`).
- v2 events from 2014-2017 have no timestamps and some have no `secondActor`. Keep them as recorded.
- Nested `ctx.storage.transactionSync` calls aren't documented, so we avoid them (see `writeRosters` vs `setRosters` in `worker/league.ts`).
- The dev league's id is 0, which is falsy. Guard with `id == null`, never `!id` (this broke game creation in `yarn dev` once).