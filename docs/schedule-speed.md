# Schedule speed for 48 schools

Prepared December 23, 2026 from the site audit (DB-01, DB-02, DB-04, DB-06, DB-07). **Nothing here is live yet.** The two database updates and the calendar function each need Greg's go-ahead. Pages, calendars and feeds show exactly what they did before.

**Live function, December 24:** production runs `public-calendar` version 21: version 19 plus the games of schools that don't use the calendar (PR 195), the "follow other schools' schedules" setting and the home school's version rule (PR 197), without step 3. The copy in this repository also holds step 3, so deploying it turns that on. Save the live source first, for the undo. Get Greg's go-ahead for step 3, or deploy the live source plus only the approved change.

| Step | What it changes | 48 schools, before | After |
|---|---|---|---|
| 1. Database: `20261223220000_schedule_speed_public_read` | Reads the public schedule once per request instead of six times, and finds divisional games through an index | Conference 3.7-5.8 s, one school 0.12-0.17 s | 0.6-0.7 s, about 0.02 s |
| 2. Database: `20261223220100_schedule_speed_match_checks` | Match checks stops repeating a platform check for every possible match | 0.7 s | 0.03 s |
| 3. `public-calendar` function | Starts its reads together, builds long feeds faster, and accepts two optional short replies | All-levels feed: about 3 s of processing (Supabase documents a 2 s limit) | About 0.6 s |
| 4. Home and bracket pages (later pull request) | Ask for the short replies | Home downloads about 117 KB compressed | About 1 KB |

The times are from a throwaway PostgreSQL 16 with this repository's migrations and 12,240 fictional games. They show the size of the change, not production times. How much step 3 saves by starting the reads together can only be measured once it is deployed.

## What was checked

- `supabase/tests/schedule-speed.sql`: the new functions return the same bytes as the earlier ones for the conference and all 48 schools, with schools on and off the platform. Match checks was compared as a site admin, an AD and a stranger. Permissions are unchanged.
- The other suites in `supabase/tests/` give the same results before and after. Five of them (`calendar-publication`, `conference-scheduling-access`, `opponent-directory`, `staff-access-management`, `tournaments`) already stop with an error in this local setup, with or without these updates.
- Both undo files were run: every function's text and permissions came back exactly, and the updates could then be applied again.
- The old and new calendar functions gave identical replies to ten kinds of request, `.ics` and JSON.
- On December 23 the production text of the three functions matched the text these updates start from.
- **Not done:** the rehearsal on ShoreConfNJ-Test. Its database did not answer on December 23. Run it before production.

## To apply, with Greg's approval

Each step works without the others. Between steps, check that the Home page, the conference calendar and one school page load.

1. Rehearse on ShoreConfNJ-Test: apply both updates, then run `supabase/tests/schedule-speed.sql` (it rolls itself back).
2. In production, check that the three functions still match the text in `supabase/rollbacks/`. If someone changed one since, stop and rebuild the update from the new text.
3. Save the checksum of `read_published_schedule` for the conference and three schools. Apply each update and compare again. Rename each migration file, and its undo file, to the version Supabase records.
4. Deploy `public-calendar` with `verify_jwt` off, as now. Compare the conference and one school's JSON and `.ics` before and after.
5. Only then merge the Home and bracket page change. If it goes first the pages still work, but each makes one extra request.

## To undo

- Database: run the matching file in `supabase/rollbacks/`. No records are changed either way.
- Function: redeploy the version that was live just before (see the note above). Home and bracket pages go back to the full schedule by themselves.

## The short replies

`view=upcoming` returns the conference games Home can show: yesterday's and today's, then six more. `tournament=<id>` returns one bracket and its games. Both work only for the conference with `format=json`, so a subscribed calendar can never receive a partial schedule. Every existing address answers as before.
