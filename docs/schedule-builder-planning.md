# Schedule Builder planning changes — local handoff

This work is confined to the Schedule Builder branch. No hosted changes, migrations, sends or deployments are part of this work. The [existing delivery workflow](schedule-committee-builder.md) still applies.

## Status, December 12

Built on the `agents/i-m-working-on-the-shore-conference-website` branch; not merged, pushed or deployed. No database change is needed: saving already accepts the new setup and game fields, and the page never offers a send the current server would reject.

- **Generator** (`js/builder-generator.js`): keeps pinned, locked and edited games with their IDs; enforces blackouts, the streak limit and games per opponent; splits each pair's hosts as evenly as its meetings allow; prefers alternating home and away and rotating last season's host. If no complete schedule fits, it names the reason and leaves the draft unchanged.
- **Date picker** (`js/playing-dates.js`, `css/builder-dates.css`): holiday reminders are computed for each year and never block play; only explicit blackouts (with notes) remove a date, and they survive saves and backups.
- **Review**: one date or one school at a time, with the grid, totals and matchup list kept in step; grid Flip, Lock/Unlock and Unlock all but pinned; conflicts listed separately from preference notes; the confirmation stays centered in the visible area, including the tall staff frame.
- **References** (`js/builder-references.js`): prior hosts come from earlier **sent** masters in `schedule_builds` (or a backup loaded for the session). Nothing records where games were actually played, so this is planned-host history only. Masters sent before this season do not exist, so expect "missing" for every pairing in the first year. A later source: `games` stores each posted school game's `home_away` and `opponent_school_id`, so a read-only lookup of last season's posted divisional games could fill the gap. The office already has read-only access to school schedules; the builder would need that query added to its shared connection. That is not built. JV/Freshman see same-year Varsity master games and possible shared-facility dates; times and venues are not in a master, so no conflict or availability is assumed.
- **Games per opponent**: any number can be built and saved. `send_schedule_build` still accepts only 1 or 2, so Send stays off above 2 with a note. Raising that needs a migration changing `meetings not in (1,2)` and the pair host rule, rehearsed on ShoreConfNJ-Test first.

Verification: `node --test tests/*.test.mjs` passed 551 tests, including page tests for pin-then-generate, last-season host rotation through shared records and the more-than-two send block. Headless Chrome with fictional schools (Colts Neck, Marlboro, Shore Regional, Holmdel): a Thanksgiving pin hosted by Shore Regional was kept, a Rosh Hashanah blackout was skipped, the confirmation was centered at 390px and 1280px and inside a scrolled tall staff frame, and the by-school view filtered correctly with no page errors. Signed-in staff screens were not checked.

Not done: a pin always fixes the host (no "either school may host" pin); blackouts apply to the whole division, not one school; history from games actually played needs result data the site does not hold.

## Meets: proposed model, not implemented

A dual meet between two schools on one day fits an existing matchup. A divisional championship or Shore Conference championship does not. A master matchup currently has one date, one home school and one away school; sending creates exactly two private assignments. The school editor's extra opponents are not independent participants in a shared event, and cannot represent a multi-day itinerary.

1. Give each meet a stable event ID, sport, gender, level, season, title, scope (dual, division or conference), organizer and optional host. Keep a participant list keyed by event and school; do not create fictitious opponents or mark every entrant away.
2. Give each event one or more sessions with stable IDs, date, optional start/end time, venue and status. Moving or canceling a session keeps its ID. An unknown time or venue is unknown, not available.
3. Review every participant's dates and each known venue/time interval against other games and sessions. Count only duals toward the pair target. Let the office review the entire event before sending a private assignment to each participating school; agree on school approval, rescheduling and withdrawal behavior before implementing.
4. Prototype a multi-school, two-day championship locally first. Then design database access rules, revision checks, private assignment delivery, calendar/feed identities and update notices together. Test date moves, cancellations, school-only transportation and duplicate prevention in a separate test environment before any production approval.
