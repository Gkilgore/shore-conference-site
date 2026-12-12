# Schedule tools

**Environment correction, December 5, 2026:** ShoreConfNJSite (`jrtcyihpdrcnhxgproyw`) is the production database backing the live website, not test or staging. Historical results below retain their original scope and dates. Future migration rehearsals, fictional seeds and fixture tests belong in a separate local/test environment; production changes require Greg's explicit authorization.

**Schedule** (December 7: the old Calendar and Schedule tabs merged) is for day-to-day work. It opens on **Month** on desktops and on **List** (from today on) on phones, as the public calendar does, with the other views a click away, and filters by **Team** (each sport for boys or girls, such as Girls Basketball, grouped by season in alphabetical order) and **Level** (Varsity, JV or Freshman, only the levels that team has). **Add game** starts a game for the team (and level) picked in the filters; each game has **Edit**, and its time and bus time can be changed in place. Clicking an empty day in Month adds a game on that date. **My Teams** is for setting up a season: **Import schedules** (CSV or PDF, a file of many teams), **Copy schedule**, **Add a team**, and on each team's page **Add game**, **Import schedule** (that team only), **Post schedule** and **Take down…**. Games that don't match the other school's entry are flagged on their row. The game editor opens as a pop-up over either tab. When adding a game it also offers **Save and add another**: the game saves and posts as usual, then a new game opens for the same team (sport, gender, level and season kept, date ready to type) with the same start time (or TBD), and for a home game the same venue; both can be changed. A line names the game just saved. Editing an existing game shows only Save game. The game editor offers sports from the school's team list, then limits gender and level to listed teams; it fills in the team's season automatically. Start time can be marked **TBD** until it is announced. **Reports** (December 8) picks games by Team, Level, Home or away, Dates (Next 7 days, Next 2 weeks, This month, Rest of the season, All dates or chosen dates) and whether to show postponed and canceled games, with quick reports for the common ones (Away games, next 2 weeks; All games, next 7 days; Home games, this month). A table shows exactly the games the report holds, and **Open PDF** opens it in a new tab to print or download: the school's logo and colors, a title built from the choices, Date, Time, Team, Home/Away, Opponent and Venue, plus Bus, Pickup, Dismissal and Return when **Include transportation** is ticked (on by default for away games; the page is then landscape). It reads the games already loaded (`js/staff-reports.js`, using the PDF tool in `js/schedule-pdf.js`); nothing is saved. **Transportation** (December 8) is a bus sheet: games are picked the way Reports picks them (Team, Level, Home or away, Dates, and **Only games without a bus yet**), with quick picks for Away games, next 2 weeks (where it opens) and Away games, this month. Each game is a row with Bus, Pickup, Dismissal and Return as fields to type in; a changed row is tinted yellow, and **Save changes (n)** saves every changed row through the game's normal save, which posts it and sends the transportation email as before. Typed changes survive changing the choices, and leaving the page with unsaved buses asks first. **Open PDF** opens the bus list (saved details) in a new tab, landscape (`js/staff-bus-sheet.js`). Transportation contacts are below the sheet. Saving a scheduled game with a bus departure sends the details to that contact and copies the AD. No transportation confirmation is required; bus confirmation does not determine the game's Scheduled, Postponed or Canceled status.

## Saved schools

The game editor searches Shore Conference schools, the saved schools every AD shares, and NJSIAA schools. An AD adding a school while entering a game chooses **Save for all ADs** or **This game only**. ADs see the schools their school added in **School settings → Saved schools** and can remove them (the old `admin.html#opponents` address opens that section). Site admins keep the master list tidy in their **Saved schools** tab (edit, merge duplicates, remove); games already saved keep their names. See [opponent search and saved schools](opponents-njsiaa.md).

Schools outside the conference can use the platform after a site admin assigns their first AD from the directory in **Staff access**. Only schools with an AD invitation can match games. Nonconference matches stay on the participating schools' schedules; only matched member-school games appear on the conference calendar.

Applied `20261118025903_private_opponents.sql` to ShoreConfNJSite (`jrtcyihpdrcnhxgproyw`, production) on November 17, 2026. Its SQL permission test passed and rolled back. The migration loads 452 NJSIAA schools with addresses and gives each school its own saved rows. Greg controls further production changes.


The earlier directory migration and public-calendar feed checks are documented in Git history.

## Saving and posting

Saving or importing a game posts it immediately when the team can be safely published; there is no draft or separate Publish step. Games from schedules that were previously taken down remain private until an AD posts that team again. Deleting a game removes its public copy. Calendar apps refresh updates on their own schedule.

## Link check

`game_link_status(school)` checks games against a school with active AD access and reports Linked or Not linked, with a reason such as "Time doesn't match" or "Colts Neck has no matching game on this date". It never returns the other school's values. A matched nonconference game is school-only; it does not enter the conference calendar. The function runs as the database owner so it can read both schools' games, so it checks the caller's invitation itself instead of using `can_manage_schedule`. That helper depends on row-level security, which an owner-run function skips.

Historical checks on ShoreConfNJSite (production):

1. As a test AD, call `game_link_status` for your own school. It should return your games.
2. Call it for another school. It should return nothing.
3. Enter a game at both test schools with one field different. The reason should name that field.

## Postponed, canceled and deleted games

A matched game that either school publishes as Postponed or Canceled stays on the conference calendar with that status. Use **Delete game** in the editor only for a game entered by mistake. A deleted game that was already published stays public until the AD reviews and publishes that team; the school page then lists it under Schedule changes as "Game removed".

`supabase/migrations/20261113005221_delete_staff_game.sql` is a draft for Greg. It grants delete on `games` (still limited by the existing row-level security policy) and adds `delete_staff_game(id, revision)`. It has not been run. Check on the test project that a test AD can delete their own draft game, cannot delete another school's, and that a published copy remains until the removal is published. The draft link check (`game_link_status`) was not changed.

## CSV import

Use **Import schedules** on My Teams (or **Import schedule** on a team's page), then **Download template**. The columns are:

`date, start_time, sport, gender, level, season, home_away, opponent, location, status, bus_departure, pickup_location, early_dismissal_time, return_time, transport_notes, notes`

Early Dismissal is optional, can be entered in the game editor or CSV, and appears in the AD's List and Day tables. When entered, it also appears on that school's public calendar and school-specific feed, but not on the conference calendar or another school's calendar. Return time remains available in the game editor and CSV.

Applied `20261116010436_early_dismissal.sql` to ShoreConfNJSite (`jrtcyihpdrcnhxgproyw`, production) on November 15, 2026 and confirmed the optional time field exists. Applied `20261116010443_game_time_tbd.sql` the same day and confirmed game start times can be left unknown. Greg controls further production changes.


- **Required:** date, sport, gender, level, home or away, opponent, and location. Use `TBD` for a start time that has not been announced.
- **Dates:** 2026-11-09 or 11/9/2026.
- **Times:** 3:45 PM or 15:45; use `TBD` when the start time is unknown.
- **Season:** if blank, the season comes from the sport.
- **Opponent:** a name matching a school in the AD's list keeps that directory identity. A typed, unlisted name is saved as entered. A match requires active AD access for both schools; only conference-member matches can appear on the conference calendar.
- **Files:** choose up to 20 CSVs, up to 1 MB each and 500 games total. Each file may contain several teams.
- **Preview:** rows are grouped by team with the source file and row number. Missing columns and invalid rows are flagged. Games already saved, or repeated across selected files, are skipped. Saving a ready row posts it immediately.

## Venues

Each school keeps a venue list under **School settings**. In the game editor, Venue is a dropdown:

- **Home game:** the school's own venues.
- **Away game against a conference school:** that school's venues. The list switches when the opponent changes.
- **Away game against anyone else:** a typed venue.

"Other venue…" is always there for one-off locations. Picking from the home school's list keeps both schools' locations spelled the same, which the match check needs.

`supabase/migrations/20261113021729_school_venues.sql` was applied to ShoreConfNJSite (`jrtcyihpdrcnhxgproyw`, production) on November 12, 2026:


- **Who can read and change lists:** anyone can read every school's list (venue names are already public on the calendars). The school's AD, the conference office and site admins can change it. The office was added on December 12, 2026 (`20261212192324_admin_list_cleanup`).
- **Every school at once:** the conference office and site admins have a **Venues** tab in the staff sidebar (`admin.html#venues`). It lists every school's venues by school, with a search box, and the same Save and Delete as School settings.
- **Activation, December 12, 2026 (Greg's approval):** applied to ShoreConfNJ-Test, where `tests/admin-list-cleanup-hosted.sql` passed 21 of 21 rolled-back checks (office, site admin, both ADs and anonymous access to venues and saved schools), then to ShoreConfNJSite (production) by CLI dry run and push. Production's three saved-school functions match TEST's, execute is granted only to signed-in staff, row security stays on, and its 19 venues and 453 directory entries were unchanged. Rollback: recreate the three venue write policies with `can_manage_schedule(school_id)` and restore the three functions from `20261212030000_shared_saved_schools` and `20261212040000_ad_remove_saved_schools`; edits the office already made stay.
- **What games store:** games still store the venue name as text, so renaming or deleting a venue doesn't change saved games.
- **Venue management is enabled:** refresh the AD dashboard and open School settings, then Venues. ADs can add a name and optional address, edit either field and choose Save, or choose Delete and confirm. Eight initial venue entries were installed for the three pilot schools. The earlier claim that production was untouched was incorrect; ShoreConfNJSite backs the live site.
- **Verification:** `supabase/tests/school-venues.sql` returned PASS for own-school add/edit/delete, duplicate-name rejection, rejection of other-school insert/edit/delete/reassignment, read-only conference-office access, and public reading without anonymous writing. The test rolled back; a separate check confirmed no test accounts or venue fixtures remained. Database access rules are enabled. The authenticated browser journey has not been exercised with a real AD login.

## Sample games for testing

`data/sample-data.js` holds the prototype's public sample games: home or away, season, game notes, bus departure, pickup, and return time. It contains no early-dismissal times; those appear on public schedules only when an AD enters one. Dates count from today. The games cover:

- games that link to the conference calendar
- games that don't link: a different time, a different location, or the other school never entered it
- postponed and canceled games
- games against schools outside the conference
- scheduled buses and games with no bus entered
- a busy day, a past game, and a winter game

To give each test AD fictional games, use a separately provisioned **local/test** Supabase environment. Never run this seed against production ShoreConfNJSite (`jrtcyihpdrcnhxgproyw`):

1. Open the test project's SQL editor (never the live project).
2. Run `supabase/seed/sample-games.sql`. It deletes the three test schools' games and sample coaches, then loads the sample games, buses, coaches, and a few waiting coach emails.
3. Run it again whenever you want a fresh set. Dates move forward with the day you run it.

It works whether or not the newer draft migrations are applied. Coaches and the email outbox load only if their tables exist.

`supabase/drafts/20261126000100_tournament_info.sql` is also a draft for Greg. It lets a tournament keep its "Rules and dates" section (see `docs/tournaments-design.md`). Run it in the test project, then save a tournament with a rules link and one unconfirmed date, review it, publish it, and confirm the public tournament page shows the confirmed director and dates, no rules link and no unconfirmed date. Confirm a tournament saved before the migration does not show as changed.

Since November 12, saving or importing posts the game; see `posting-on-save.md`. Anything above that mentions drafts or publishing describes the earlier workflow.

**Historical database steps completed November 12 in ShoreConfNJSite (`jrtcyihpdrcnhxgproyw`, production):** `20261113005221_delete_staff_game.sql`, then `20261113005231_post_on_save.sql`, then `supabase/tests/post-on-save.sql` (PASS, rolled back). See `posting-on-save.md` for compatibility changes and verification limits. Earlier draft instructions above describe the previous workflow, not authorization to replay migrations.


## Moved games

When a game marked Postponed is later posted at a different date or time, the website leaves a white **Moved** note on the old date ("To Dec 3, 4:00 PM"); clicking it jumps to the new date. The game at its new date gets an asterisk after its time and an **Originally** line in its details. A date fixed without first marking the game Postponed leaves no note. Subscribed calendars do not get the note: their event simply moves, and its description says where it was. On the conference calendar the note appears once both schools have entered the new date.

`supabase/migrations/20261117020828_moved_game_notes.sql` adds the list of moved games to `read_published_schedule`, using only each team's current publication, so withdrawn schedules stay hidden. It has not been applied to any Supabase project. Apply it to the test project, then redeploy `public-calendar`; until then the site works as before, without notes.
