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

## Meets

**Hidden for now (Alexa, December 15).** The Meets tab no longer shows in the conference office view. The code, the `conference_meets` table and the calendar feed stay in place (no meets had been posted), so showing it again is one line in `selectView` in `js/staff-schedule.js`.

**December 12 (Greg).**
- **Who posts:** the conference office creates championships and other multi-school meets. They go straight onto the calendars, like tournaments. Schools do not confirm attendance; a meet such as the Shore Conference track championship happens regardless.
- **Dual meets:** a dual meet between two schools is a matchup, so it is scheduled in Schedule Builder like a game, with any number of meetings.
- **Small meets:** a one-day meet an AD sets up with several schools can still be entered as one game with extra opponents (tri-meet, quad).

**Staff Meets tab** (`js/staff-meets.js`, conference office and site admins), with these fields:
- title, sport, gender (including Boys and Girls), level and season;
- the participating schools, with Select all;
- one to ten days, each with a date, an optional time, a location, a status (Scheduled, Postponed, Canceled) and notes;
- notes for the whole meet.

Saving posts the meet; Remove takes it off every calendar after a confirmation. A stale tab cannot overwrite a newer change.

**Calendars** (`supabase/functions/public-calendar/calendar.mjs`):
- Each day is one entry on the conference calendar and on each participating school's calendar and feed, titled "Boys & Girls Varsity Track · Shore Conference Championship · Day 1 of 2".
- Moving or postponing a day keeps its identity, so subscribed calendars update it in place.
- A day without a time is all day.
- A school's calendar shows its meets even before it posts its own schedule, as with tournaments.
- The conference calendar's varsity default and the gender and level filters apply as for games. Separate boys' and girls' meets that match combine under the Boys & Girls rule.

**Database:** migration [`20261212214156_conference_meets.sql`](../supabase/migrations/20261212214156_conference_meets.sql) adds `conference_meets`. Anyone can read it (RLS on); writes go only through the checked `save_conference_meet` and `delete_conference_meet`, for the conference office and site admins. The checks require:
- conference member schools;
- a listed sport;
- real dates and times;
- day identities that differ.

**Verified:** [`tests/conference-meets-database.sql`](../tests/conference-meets-database.sql) passed in an isolated local database. All Node tests pass, including `tests/calendar-meets.test.mjs`. The Meets tab was checked in the staff preview at desktop and phone widths.

**ShoreConfNJ-Test, December 12:**
- The migration was applied with the Supabase CLI from a scratch folder linked only to Test; the dry run listed only this file. `public-calendar` was redeployed there.
- A fictional "QA Championship" (May 2031; Marlboro and Colts Neck; day 2 Postponed) appeared through the deployed function on the conference calendar and Marlboro's calendar, with Day 1 of 2 and Day 2 of 2. It did not appear on Shore Regional's. Marlboro's feed carried day 2 as postponed under its own identity.
- Deleting that QA record was declined by the agent session, so it remains on Test only (id `b7516124-a635-4d5b-b67a-8f8e134b4cb3`); remove it in the Test SQL editor.

**Production (ShoreConfNJSite), December 13, with Greg's approval:**
- The migration was applied with the Supabase CLI from a scratch folder linked only to production; the dry run listed only this file, and it is recorded as `20261212214156`. `public-calendar` v18 was deployed (v17 plus the meets lines; `verify_jwt` still off).
- Afterwards RLS was on, anonymous and signed-in visitors could only read the table, only signed-in staff could call the save and remove functions, the security advisor showed nothing new, and there were no meets yet.
- The conference, Shore Regional and Marlboro calendars and the conference and Shore Regional feeds were byte-for-byte identical before and after. The API log showed the deployed function reading `conference_meets`.
- The Meets tab takes effect when this branch is merged. Rollback: redeploy `public-calendar` from main before this merge; the table and its functions can stay, since nothing else uses them.

**Not built yet:**
- bus times for meets;
- conflict checks between a meet and a school's games;
- showing meets in the staff Schedule list (they show on the public calendars and feeds);
- emails when a date changes.
