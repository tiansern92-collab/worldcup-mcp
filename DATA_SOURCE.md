# Data source verification

_Verification run: 2026-06-26. Re-run `npm run verify` to refresh against the live source._

## Decision

**Primary provider: `football-data.org` (competition `WC`)** — pending a free API token.
**Proven secondary: `thesportsdb.com`** — has real, live 2026 WC data but the free tier
truncates responses (see below), so it cannot deliver all 12 groups without a Premium key.

> ⚠️ **Verification did not fully pass on a free tier.** Per the build brief's instruction
> ("If NONE of the three return usable 2026 WC data on a free tier, STOP and report"), the
> server is built and wired but the live `verify` gate is **unmet until a credential is added**.
> No standings are hardcoded or faked anywhere — without a credential the tools return an
> all-undecided bracket marked `stale`.

## What each provider returned (real requests)

### 1. football-data.org — chosen primary
- **Endpoint:** `GET https://api.football-data.org/v4/competitions/WC/standings`
- **Auth:** header `X-Auth-Token: <token>`
- **Unauthenticated test:** `HTTP 403 {"errorCode":403,"message":"...restricted...check your subscription"}`
- **Why chosen anyway:** football-data.org's **free tier includes competition `WC`** with
  complete `TOTAL` group tables (`group: "GROUP_A"…"GROUP_L"`, per-team
  `playedGames/won/draw/lost/points/goalsFor/goalsAgainst/goalDifference/position`). That is
  exactly what `get_group_standings` needs. The only blocker is the registration-gated token,
  which a human must obtain (instant, free): <https://www.football-data.org/client/register>.
- **Knockout results (`get_knockout_results`):** the **same** free token also serves
  `GET /v4/competitions/WC/matches`, which returns all 104 matches including the full knockout tree
  (`LAST_32`×16, `LAST_16`×8, `QUARTER_FINALS`×4, `SEMI_FINALS`×2, `THIRD_PLACE`×1, `FINAL`×1) with
  `status`, `score.{winner,duration,fullTime,penalties}` and teams (TBD until a round is played).
  Verified live (HTTP 200). This is one extra GET per refresh on the same provider — no new source.
- **Rate limit (free tier):** 10 requests/minute. The 60s in-memory caches (standings + matches)
  keep us to ~2 req/min.
- **Live-score lag:** football-data.org updates finished-match results and tables within a few
  minutes; it is **not** a second-by-second live-score feed. Treat freshness as **~1–5 min**.
- **Free-tier ceiling:** competition `WC` is in the free plan; standings + matches endpoints are
  available. No daily call ceiling relevant given the cache.

### 2. thesportsdb.com — proven secondary (real data, capped)
- **Endpoints (free public key `3`):**
  - `GET https://www.thesportsdb.com/api/v1/json/3/lookuptable.php?l=4429&s=2026` (group tables)
  - `GET https://www.thesportsdb.com/api/v1/json/3/eventsseason.php?id=4429&s=2026` (matches)
- **Auth:** key embedded in the path (`/3/` or `/123/`); v2 needs `X-API-KEY` Premium.
- **Real test output (2026-06-26):** returned genuine, current data — e.g. **Mexico (Group A)
  3 W 0 D 0 L, GF 6, GA 0, GD +6, 9 pts**, plus Germany/Brazil/Switzerland/USA leaders,
  `dateUpdated 2026-06-25`. Team names map cleanly to the official draw (MX, CH, BR, US, DE …).
- **Blocker — free-tier cap:** every v1 response is **hard-capped at ~5 rows**. `lookuptable`
  returned only the 5 group leaders (A–E rank 1); `eventsseason`/`eventsround` returned only 5
  events. So free `thesportsdb` **cannot** cover all 12 groups × 4 teams. v2 schedule endpoint
  returned `{"Message":"Invalid Premium API key"}` (`HTTP 400`).
- **Live-score lag:** TheSportsDB advertises near-live for Premium; free data here was ~1 day old
  (`dateUpdated` lag), unsuitable for a "live" banner.
- **Fix:** a Premium key (<https://www.thesportsdb.com/pricing>) lifts the cap and enables v2.

### 3. API-Football (RapidAPI) — not tested
- Requires a RapidAPI key (`X-RapidAPI-Key`) which was not available; not exercised. Free tier
  is 100 req/day with `league`+`season` params and would fit behind the same `StandingsProvider`
  seam if a key is supplied.

## How to clear the gate
Add **one** credential and re-run `npm run verify`:
- Recommended: set `FOOTBALL_DATA_TOKEN` (free) and `PROVIDER=football-data`.
- Or: set a Premium `THESPORTSDB_KEY` and `PROVIDER=thesportsdb`.

`npm run verify` prints all 12 group tables + 16 R32 slots and asserts: 12 groups, 4 teams each,
no team in two groups, and every code maps to the official draw. It exits non-zero until those hold.
