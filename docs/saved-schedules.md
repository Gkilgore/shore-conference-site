# Saved schedules

December 12, 2026 — Greg's unfinished Schedule Builder save management.

The staff UI and pending migration are tracked in Git. The database migration has not been applied to production or ShoreConfNJ-Test.

## Staff workflow

Open **Saved schedules** in the staff sidebar (`admin.html#saved-schedules`) or **Manage saved schedules** in Schedule Builder. The default list contains unfinished shared saves and this account's browser draft on this device. Search by team, division, year or creator. **View** previews matchups; conference/site admins can **Continue** in the builder. **Delete** asks for confirmation and removes only the reviewed unfinished save. A changed shared revision or browser draft must be refreshed before deletion.

The **Sent to ADs** list is read-only delivery history. Sending automatically removes completed work from the unfinished list and clears its linked browser draft after a server receipt. It retains the sent master: school assignments and conference-only calendar defaults depend on it. Sending still does not post school games. No action deletes a posted game or a sent assignment.

This tool manages unfinished schedules only. Saved schools and locations keep their existing tools. AD schedule building is deferred.

## Ownership and access

- Conference and site admins see all shared saves, including earlier saves without a recorded creator.
- ADs see and may delete only saves they personally created. The database enforces this even outside the screen. No new AD create/update/send permission is granted.
- New saves record the verified invited email automatically. Browser-supplied ownership is ignored. Earlier saves retain an unknown creator; ownership is not guessed or backfilled.
- The signed-in builder uses account-specific browser storage. The standalone browser key remains separate and is preserved. Shared IDs and revisions survive reloads, so opening a browser copy does not create a duplicate shared save. A deleted shared ID remains rejected in an old tab.
- Without the new database update, existing conference saving/sending still works; shared Delete is disabled with an explanatory message. Account browser drafts can still be removed.

## Database update and activation

Migration: [`20261212135116_saved_schedule_management.sql`](../supabase/migrations/20261212135116_saved_schedule_management.sql), generated using the installed Supabase CLI. It adds nullable `created_by_email` with a verified-email default for future rows, an index and a creator-aware read policy. A checked `delete_schedule_build(id, revision)` function verifies the current invitation, locks the row, checks the reviewed revision, and rejects sent records or records with assignments. Direct table writes remain denied. It changes no login settings, school games, assignments, send behavior or existing record ownership.

Before activation, inspect the target's current schema and migration history, rehearse on ShoreConfNJ-Test, then obtain Greg's explicit approval for this production scope through the [database workflow](supabase-agent-workflow.md). If MCP records a different migration version, rename the local file to match. Deploy the database update before enabling shared deletion in staff pages.

Rollback: restore the previous staff UI; revoke authenticated execution of both public/private `delete_schedule_build(uuid,integer)` functions; restore the earlier `builder_office_read` policy from `20261212011552_schedule_builder.sql`. Keep the creator column and values to preserve ownership history. Rollback cannot recover a draft that a user already confirmed deleting; no bulk cleanup or data removal is part of rollback.

## Verification

All 526 tests passed with `node --test tests/*.test.mjs`, covering account scoping, reviewed deletion, changed browser drafts, stale/deleted shared copies, completed work, older-schema compatibility and existing site behavior. `tests/saved-schedules-database.sql` also passed in a new isolated local PostgreSQL database, using fictional accounts and the earlier builder permission fixture. It checks ownership, all three roles, direct-write denial, anonymous/removed-invitation denial, stale and missing revisions, sent-record protection, retained assignments/defaults and no public school games. This is not a hosted Auth/email integration test.

The real staff controllers, markup and styles passed nine checks in `tests/admin-workspace-preview.html?saved=1`, using in-memory fictional saves. Chrome was checked at desktop and 390px widths with populated and empty lists, a deletion confirmation/cancel and continuation into the builder. The iframe confirmation stays within the visible part of the screen.
