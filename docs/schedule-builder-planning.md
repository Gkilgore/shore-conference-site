# Schedule Builder planning changes — local handoff

This work is confined to the Schedule Builder branch. No hosted changes, migrations, sends or deployments are part of this work. The [existing delivery workflow](schedule-committee-builder.md) still applies.

## Status, December 12

Built on the `agents/i-m-working-on-the-shore-conference-website` branch; not merged, pushed or deployed. Saving already accepts the new setup and game fields. One database change updates the send checks (below); it is live on ShoreConfNJ-Test and in production (Greg approved, December 12). Production accepted the earlier builder's masters before this change and still does.

- **Generator** (`js/builder-generator.js`): keeps pinned, locked and edited games with their IDs; enforces blackouts, the streak limit and games per opponent; splits each pair's hosts as evenly as its meetings allow; prefers alternating home and away and rotating last season's host. If no complete schedule fits, it names the reason and leaves the draft unchanged.
- **Date picker** (`js/playing-dates.js`, `css/builder-dates.css`): holiday reminders are computed for each year and never block play; only explicit blackouts (with notes) remove a date, and they survive saves and backups.
- **Review**: one date or one school at a time, with the grid, totals and matchup list kept in step; grid Flip, Lock/Unlock and Unlock all but pinned; conflicts listed separately from preference notes; the confirmation stays centered in the visible area, including the tall staff frame.
- **References** (`js/builder-references.js`): prior hosts come from earlier **sent** masters in `schedule_builds` (or a backup loaded for the session). Nothing records where games were actually played, so this is planned-host history only. Masters sent before this season do not exist, so expect "missing" for every pairing in the first year. A later source: `games` stores each posted school game's `home_away` and `opponent_school_id`, so a read-only lookup of last season's posted divisional games could fill the gap. The office already has read-only access to school schedules; the builder would need that query added to its shared connection. That is not built. JV/Freshman see same-year Varsity master games and possible shared-facility dates; times and venues are not in a master, so no conflict or availability is assumed.
- **Games per opponent**: 1 to 180 can be built, saved and sent (3,000 games at most). The page's earlier block on sending more than two was removed once the server accepted them.

Verification: `node --test tests/*.test.mjs` passed 551 tests, including page tests for pin-then-generate, last-season host rotation through shared records and sending three games per opponent. Headless Chrome with fictional schools (Colts Neck, Marlboro, Shore Regional, Holmdel): a Thanksgiving pin hosted by Shore Regional was kept, a Rosh Hashanah blackout was skipped, the confirmation was centered at 390px and 1280px and inside a scrolled tall staff frame, and the by-school view filtered correctly with no page errors. Signed-in staff screens were not checked.

Not done: a pin always fixes the host (no "either school may host" pin); blackouts apply to the whole division, not one school; history from games actually played needs result data the site does not hold.

## Database change: send checks

Migration [`20261212202531_builder_send_rules.sql`](../supabase/migrations/20261212202531_builder_send_rules.sql) replaces only `shore_private.send_schedule_build`, so the server applies the builder's rules when a master is sent:
- It accepts 1 to 180 games per opponent, up to 3,000 games.
- It requires each pair's hosts to split as evenly as its meetings allow (1-1, 2-1, 2-2). For two meetings this is the same rule as before.
- It refuses a game on a blackout date or a school over the home/away streak limit.

A master without the new settings has no blackouts and no limit, so the current live page sends exactly as before. `create or replace` keeps the function's owner, security definer, empty search path and grants (authenticated execute only). It changes no tables, records, permissions or logins.

- **Inspection (read-only, both projects):** 51 migrations each, ending `20261212192324`, matching the repository. Both ran the `20261212131825` function body exactly (same hash), so no outside change is overwritten. Production had 0 saved masters, 0 assignments, 103 teams and 204 games.
- **Local:** [`tests/builder-send-rules-database.sql`](../tests/builder-send-rules-database.sql) passed in an isolated PostgreSQL 18 database, after the earlier builder rehearsals it includes:
  - Each new rule refuses the send and leaves a draft with no assignments.
  - Malformed settings are refused.
  - 48 schools at three meetings hits the 3,000-game limit.
  - Three-, two- and one-meeting masters send (36 assignments).
- **ShoreConfNJ-Test, December 12:** applied with Supabase CLI 3.6.0 `db push --remote` from a scratch folder linked only to that project. The dry run listed only this file. History recorded `20261212202531`, and the installed body matches the file. [`tests/builder-send-rules-hosted.sql`](../tests/builder-send-rules-hosted.sql) passed 10 of 10 as the fictional QA office, then rolled back; no QA records remained.
- **Production, December 12 (Greg approved):** the first push was stopped by the agent session's permission check, and production was left unchanged. After Greg approved this migration for ShoreConfNJSite, it was applied the same way; the dry run again listed only this file.
  - History records `20261212202531` (52 migrations), and the installed body matches the file and ShoreConfNJ-Test.
  - Security definer, empty search path and grants are unchanged. Anonymous users cannot run either send function, and RLS stays on for both builder tables.
  - Counts were the same before and after: 0 masters, 0 assignments, 103 teams, 204 games. Nothing in the security advisor's list involves this function.
  - No test records, sends or other changes were made in production.

Rollback: re-create the function from `20261212131825_builder_school_teams.sql` (`create or replace` with that body). No records need cleanup.

## Meets: proposed model, not implemented

A dual meet between two schools on one day fits an existing matchup. A divisional championship or Shore Conference championship does not. A master matchup currently has one date, one home school and one away school; sending creates exactly two private assignments. The school editor's extra opponents are not independent participants in a shared event, and cannot represent a multi-day itinerary.

1. Give each meet a stable event ID, sport, gender, level, season, title, scope (dual, division or conference), organizer and optional host. Keep a participant list keyed by event and school; do not create fictitious opponents or mark every entrant away.
2. Give each event one or more sessions with stable IDs, date, optional start/end time, venue and status. Moving or canceling a session keeps its ID. An unknown time or venue is unknown, not available.
3. Review every participant's dates and each known venue/time interval against other games and sessions. Count only duals toward the pair target. Let the office review the entire event before sending a private assignment to each participating school; agree on school approval, rescheduling and withdrawal behavior before implementing.
4. Prototype a multi-school, two-day championship locally first. Then design database access rules, revision checks, private assignment delivery, calendar/feed identities and update notices together. Test date moves, cancellations, school-only transportation and duplicate prevention in a separate test environment before any production approval.
