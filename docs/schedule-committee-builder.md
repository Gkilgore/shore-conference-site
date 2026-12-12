# Schedule Builder

December 11, 2026 - Greg's office-to-AD workflow

The conference office builds a divisional master, checks opponents, home/away, game counts and conflicts, then sends private assignments to ADs. ADs can change dates, opponents and other details, add times and transportation, and approve posting to their own school calendars. Sending never posts a school calendar. The old Committee schedule, AD calendar and Public school calendar preview buttons are removed.

## Current implementation and activation

The branch contains the builder, authenticated shared-workspace adapter, school assignment inbox, private-save/explicit-post editor actions, database migration and conference-default calendar projection. **Activated in production December 11, 2026 with Greg's approval:** migration `20261212011552_schedule_builder` (recorded under that version) and `public-calendar` v12 (production's v11 plus only the conference-default change). Later that day `team_seasons` and `multi_team_games` were applied too (after the same test-first rehearsal) and `public-calendar` v13 was deployed from this branch; production history now matches `supabase/migrations/`. Main's varsity-only conference rule (8d81984) was merged in and deployed the same evening as `public-calendar` v14, identical to this branch's function; it removed 43 JV, freshman and scrimmage events from the conference calendar and feed, and school calendars were unchanged. The staff pages using it go live when this branch is merged. The standalone page saves only in this browser; Send stays disabled until the authenticated staff workspace can read the installed shared tables. The banner reports this accurately. No success message claims delivery without a server receipt.

Open **Schedule Builder** in [Staff](../admin.html#committee), or use the [standalone workspace](../committee-builder.html) for local work. New schedules have no schools, dates, matchups or division name filled in. All conference schools are available for selection. No sample games are inserted. The old stock browser preview stays in its original storage key and is not loaded. Other saved browser work is restored as an unsent draft, preserving the old copy. Opening a backup also restores an unsent master; old simulated release flags cannot count as real delivery.

The Girls Tennis master PDF containing dates and opponent codes is still needed. Division PDFs do not establish those dates. No PDF schedule has been imported or represented as official data.

## Office workflow

1. **Set up:** choose sport, gender, level, season, year, division and participating schools. Select all and Clear selection act on the roster. The roster does not edit published divisions.
2. **Choose dates:** click, drag or Shift-click dates in the calendar. Fall and spring show four months; winter shows five. Side arrows slide the window one month. Clear all dates clears dates outside the visible window too. Pasted ISO dates stay synchronized. The calendar windows are navigation defaults, not official season restrictions.
3. **Build:** generate one or two games per opponent, or enter individual matchups. Replacement requires confirmation. Round-robin generation balances hosts, uses one round per chosen date and leaves extra dates open. An open date is not a bye assignment.
4. **Review and send:** inspect the grid, matchups and per-school Games/Required/Home/Away counts. A house means home and a bus means away, with accessible names and no repeated visible label. Missing or extra pairings, same-day overlaps, unselected dates, repeated hosts in a two-game pairing and home/away differences over one block sending. The server also checks existing school games and previously sent masters before creating assignments.

Shared saving uses checked revisions so an older tab cannot overwrite a newer master. Sending creates both schools' assignments in one transaction. Repeating a confirmed send returns its original receipt. The sent master stays fixed; starting another schedule creates a separate master. Revisions to already-sent masters, withdrawals and notices remain future work; creating a duplicate overlapping master is blocked.

The generator does not implement venue availability, school-specific blackouts, rest rules or sport-specific exceptions. The current checks are intentionally strict. Confirm additional sport rules before broader rollout. Co-ops and unresolved PDF codes still need scheduling identities; do not invent school mappings.

## AD workflow

School staff see **Assignments from the conference** on Schedule. **Finish assignment** opens the full school game editor, filled from their own private assignment. They can change its team, date, opponent, home/away, time, venue, status, notes and transportation.

- **Save assignment privately** stores only the assignment. It creates no school game, public copy or transportation email.
- **Post game to school calendar** explicitly calls the existing game saver after checking for a same-team/date conflict. It creates one normal school game and records that game's identity on the assignment. Retries and stale tabs cannot create a second game. Normal school save/post/email behavior applies from that point.
- **Open game** returns to the normal editor after posting. Other school calendars are untouched. No office tool edits an AD's saved details.

The ordinary Save game and CSV-import workflow is unchanged. This private assignment stage precedes normal entry; it does not silently convert every existing site save to a private draft.

## Schools without AD access

The conference calendar prefers a posted listing from an active opponent under the existing one-school listing rules. If neither school's approved game supersedes the assignment and at least one school has no AD access, the sent master can supply a conference-only default. It carries the master date, opponent and host, with time/location to be confirmed. Untimed feed events use a date-only entry. No default appears on a public school calendar, and no assignment edit or bus information enters this projection. Once both schools have AD access, ordinary two-school matching applies.

## Storage and access

`schedule_builds` holds the master JSON, revision and sent receipt. `schedule_assignments` holds one private document per master matchup/school, its revision and its eventual posted game ID. Every new table has RLS. Only conference office/site admins read and save masters or send them. ADs read and change only their own assignments. Office users cannot read private assignment details. Direct browser writes to either table are denied; checked functions perform mutations. Each call checks the current verified invitation, including after access is removed.

Browser backups remain useful for recovery and moving local work. Shared saving is separate and explicitly labeled. New schedule and Open backup ask before replacing work. Backups open in a new tab, with download only if blocked.

## Verification and production review

Migration: [`20261212011552_schedule_builder.sql`](../supabase/migrations/20261212011552_schedule_builder.sql), generated with Supabase CLI 3.6.0. It adds the two RLS tables, indexes, checked save/send/assignment functions, and a read-only public default projection. It does not update existing school games, replace the game saver, change users, modify login settings or backfill data.

Rehearsal: [`tests/schedule-builder-database.sql`](../tests/schedule-builder-database.sql) runs only against a new empty local PostgreSQL database with separate fixtures. It mirrors production's role grants (no anonymous `shore_private` access; `service_role` inherits nothing) and checks office/AD/anonymous access, the calendar function's `service_role` read of defaults, foreign-school denial, removed invitations, stale revisions, atomic send/retries, failed-send rollback, duplicate-master rejection, private saving and explicit posting. The existing normal game saver is doubled in that test; this is not a complete hosted Supabase/Auth integration test. Run `node --test tests/*.test.mjs` for model, calendar, inbox, shared-operation and existing site regressions.

Production target is `ShoreConfNJSite` (`jrtcyihpdrcnhxgproyw`), not a dev database. After applying, RLS and grants were confirmed and the live conference and school calendars and conference feed were byte-for-byte unchanged (no master has been sent). Rollback: redeploy the previous `public-calendar` (v12 for the multi-team change, v11 for the builder change: the pre-multi-team `calendar.mjs` and the `handler.mjs` committed before this branch), then revoke or drop the four public builder functions. December 11 inspection (read-only): production history matches the repository except `team_seasons` and `multi_team_games`, which are not applied and which this migration does not need; the deployed `public-calendar` (v11) predates the multi-team calendar change. The inspection found that `service_role` had no grant on the defaults reader, which would have made the conference calendar fail; the migration now grants it. Production `save_staff_game` is security-invoker, and its `can_manage_schedule` check relies on `users` RLS, so it passes when called through the security-definer assignment function; the builder's own check (`builder_access`, forced owner school, stripped game ID) is the effective guard there. Follow [the database workflow](supabase-agent-workflow.md), including recording the actual migration version after application. Roll back application code and calendar function first if needed; retain the new private tables to preserve any received work. Remove new objects only after a separate data-retention review; do not drop school games that ADs chose to post.

Hosted rehearsal, December 11, on ShoreConfNJ-Test (production's 42 migrations plus this one; schema matched production apart from formatting): 26 checks passed with the real game saver. Office: no direct table writes, stale send rejected, retried send returns the original receipt with exactly 6 assignments, office cannot read assignments, sent master fixed, overlapping duplicate rejected, sending creates no games. AD: own assignments only, no master access, foreign and direct writes denied, private save creates no game/public copy/transportation, stale save rejected, explicit post creates one game for the assignment's school (forged school and game ID ignored) and posts it, re-post rejected, same-date conflict blocks posting. Anonymous access denied. The calendar function (`service_role`) reads defaults; a posted listing supersedes its default; defaults appear only on the conference calendar and feed (date-only), never on school calendars. The removed-invitation check ran only in the local rehearsal.

The standalone builder's first screen was checked with headless Edge at desktop width and inside a 390px frame. Signed-in staff screens (AD inbox, posting editor) still need a visual check. Previous calendar/layout checks do not count as verification of this new workflow.
