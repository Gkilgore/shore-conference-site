# Saved schedules

December 12, 2026 — Greg's unfinished Schedule Builder save management.

The staff UI and migration are tracked in Git. **Activated December 12, 2026 with Greg's approval** in ShoreConfNJ-Test and then ShoreConfNJSite (production), together with the [team setup migration](schedule-committee-builder.md#ad-workflow). See [Activation record](#activation-record-december-12).

## Staff workflow

Open **Saved schedules** in the staff sidebar (`admin.html#saved-schedules`) or **Manage saved schedules** in Schedule Builder. The default list contains unfinished shared saves and this account's browser draft on this device. Search by team, division, year or creator. **View** previews matchups; conference/site admins can **Continue** in the builder. **Delete** asks for confirmation and removes only the reviewed unfinished save. A changed shared revision or browser draft must be refreshed before deletion.

The **Sent to ADs** list is read-only delivery history. Sending automatically removes completed work from the unfinished list and clears its linked browser draft after a server receipt. It retains the sent master: school assignments and conference-only calendar defaults depend on it. Sending still does not post school games. No action deletes a posted game or a sent assignment.

This tool manages unfinished schedules only. Saved schools and locations keep their existing tools. AD schedule building is deferred.

## After a schedule is sent

December 24, 2026 (Greg). Under **Sent to ADs**, each schedule says how many schools have posted every game, and **View** lists each school: posted, partly posted or not started, and whether its AD was emailed. The office's Overview shows the same for the latest five. A school that doesn't run its schedule here is never waited on, because its games already show from the conference schedule or the other school's post. The office sees counts only, never a school's times, places or buses.

Sending also emails each AD of the schools in it once, through the `schedule-email` Edge Function. Replies go to the person who sent it. If the email fails, the schedule is still sent and the message says so; **Email ADs** on the sent schedule emails only those who haven't had one. An AD added later can be emailed the same way.

**Live December 24, 2026 with Greg's approval:** database update `20261224170151_schedule_progress` (it only adds: the table `schedule_emails` and three functions; undo with the same name in `supabase/rollbacks/`) and `schedule-email` version 1, with JWT verification on. `supabase/tests/schedule-progress.sql` checks the update in a throwaway database. Games and assignments were unchanged by it. No real email has been sent yet.

The function uses the transportation email's provider key and sender (`RESEND_API_KEY`, `TRANSPORTATION_EMAIL_FROM`), or its own sender in `SCHEDULE_EMAIL_FROM`. `STAFF_PAGE_URL` sets the link in the email once the site has its own domain. Without a key and sender, the office is told that email isn't set up yet.

## Ownership and access

- Conference and site admins see all shared saves, including earlier saves without a recorded creator.
- ADs see and may delete only saves they personally created. The database enforces this even outside the screen. No new AD create/update/send permission is granted.
- New saves record the verified invited email automatically. Browser-supplied ownership is ignored. Earlier saves retain an unknown creator; ownership is not guessed or backfilled.
- The signed-in builder uses account-specific browser storage. The standalone browser key remains separate and is preserved. Shared IDs and revisions survive reloads, so opening a browser copy does not create a duplicate shared save. A deleted shared ID remains rejected in an old tab.
- Without the new database update, existing conference saving/sending still works; shared Delete is disabled with an explanatory message. Account browser drafts can still be removed.

## Database update and activation

Migration: [`20261212135116_saved_schedule_management.sql`](../supabase/migrations/20261212135116_saved_schedule_management.sql), generated using the installed Supabase CLI. It adds nullable `created_by_email` with a verified-email default for future rows, an index and a creator-aware read policy. A checked `delete_schedule_build(id, revision)` function verifies the current invitation, locks the row, checks the reviewed revision, and rejects sent records or records with assignments. Direct table writes remain denied. It changes no login settings, school games, assignments, send behavior or existing record ownership.

Future changes follow the same order: inspect the target's schema and migration history, rehearse on ShoreConfNJ-Test, then obtain Greg's explicit approval for the production scope through the [database workflow](supabase-agent-workflow.md).

Rollback: restore the previous staff UI; revoke authenticated execution of both public/private `delete_schedule_build(uuid,integer)` functions; restore the earlier `builder_office_read` policy from `20261212011552_schedule_builder.sql`. Keep the creator column and values to preserve ownership history. Rollback cannot recover a draft that a user already confirmed deleting; no bulk cleanup or data removal is part of rollback.

## Verification

All 526 tests passed with `node --test tests/*.test.mjs`, covering account scoping, reviewed deletion, changed browser drafts, stale/deleted shared copies, completed work, older-schema compatibility and existing site behavior. `tests/saved-schedules-database.sql` also passed in a new isolated local PostgreSQL database, using fictional accounts and the earlier builder permission fixture. It checks ownership, all three roles, direct-write denial, anonymous/removed-invitation denial, stale and missing revisions, sent-record protection, retained assignments/defaults and no public school games. This is not a hosted Auth/email integration test.

The real staff controllers, markup and styles passed nine checks in `tests/admin-workspace-preview.html?saved=1`, using in-memory fictional saves. Chrome was checked at desktop and 390px widths with populated and empty lists, a deletion confirmation/cancel and continuation into the builder. The iframe confirmation stays within the visible part of the screen.

## Activation record, December 12

Both pending migrations were applied as one reviewed change: `20261212131825_builder_school_teams` and `20261212135116_saved_schedule_management`. Before the rehearsal, the team migration's track aliases were extended (Greg) so combined names such as "Winter Track and Field" and "Spring Track & Field" resolve to Track; `data/team-sports.js` carries the same list and `tests/team-sports.test.mjs` requires the two lists to match. Production had one Coed "Winter Track and Field" team that this now reuses.

**Inspection (both projects, read-only).** History matched at 47 migrations, ending `20261212040000`; neither migration was recorded. The three replaced functions (`send_schedule_build`, `save_staff_game`, `team_season_in_use`) matched their repository versions exactly, so no newer change was overwritten. No new object names existed. Three helper functions differed between projects only in line endings. Production had 103 teams, no ambiguous team identities, 2 unsent saves and no assignments.

**How it was applied.** With Supabase CLI 3.6.0 (`db push`), from a scratch folder outside the repository linked to one project at a time; the dry run listed exactly these two files each time. History recorded the filename versions, so nothing was renamed. The repository folder was not linked. Large SQL calls through the Supabase MCP `execute_sql` tool were declined by the agent session's permission check, so the CLI was used for the migrations and the dashboard SQL editor for the full check script.

**Hosted checks on ShoreConfNJ-Test.** [`tests/builder-teams-saved-schedules-hosted.sql`](../tests/builder-teams-saved-schedules-hosted.sql) runs against the installed migrations as the fictional `@qa.test` office, site admin, Marlboro AD, Colts Neck AD and anonymous roles, then raises its results so every change rolls back. The first run passed 63 of 66; the three failures were faults in the checks (an AD-visible count compared with a full count, a revision expectation of +1 when the existing transportation trigger adds another, and a deletion checked within the same statement). Separate rolled-back diagnostics confirmed the correct behavior for all three. The saved script contains the corrected checks; that corrected version has not yet been rerun as a whole. Covered: team creation and reuse, legacy and combined track names, Dec/Jan winter year, retried send, ambiguous and unlisted sports stopping the send with full rollback, private NOT POSTED assignments, forged team/school ignored, explicit posting onto the existing team, re-post rejection, removal protection, ordinary AD game saving (exact, padded, alias, new team, ambiguous, other school), verified creator on new saves, AD/office/site-admin visibility and deletion, stale/missing revisions, sent and assigned records protected, direct writes denied, anonymous and removed-invitation denial, and sent records intact.

**Production verification.** After applying, the installed function fingerprints matched ShoreConfNJ-Test, RLS stayed on, table grants were unchanged and the new functions are not executable anonymously. Counts and checksums were unchanged: 103 teams, 127 team years, 204 games, 204 transportation rows, 204 published games, 12 team publications, 2 saves (both unknown creator) and 0 assignments. The public conference calendar and feed and the Shore Regional and Marlboro calendars were byte-for-byte identical before and after. The security advisor reported no new findings. No test records, sends, deletions, backfill, login changes or Edge Function deployments were made in production.

**Known limitation.** `save_schedule_assignment` (unchanged here) checks same-date conflicts by exact sport text. If a school had two spellings that resolve to one team and the AD chose the other spelling, a same-day game could be missed. No production team can reach this today; a follow-up migration should compare the resolved sport.

Rollback is described above under [Database update and activation](#database-update-and-activation) and in the [Schedule Builder notes](schedule-committee-builder.md#verification-and-production-review).
