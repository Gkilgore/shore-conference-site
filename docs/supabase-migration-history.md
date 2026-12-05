# Supabase migration history reconciliation

**Project:** `ShoreConfNJSite` (`jrtcyihpdrcnhxgproyw`), the project used by the website's public configuration.  
**Reviewed:** December 5, 2026.

## Applied migrations

The remote Supabase ledger contains 29 entries. Each entry's name matches a local migration filename suffix, but its recorded version differs from the previous local filename. The 29 repository files were renamed to use the remote version IDs; their SQL contents were not changed. No database migration was run during this reconciliation.

| Remote version | Migration | Previous local filename | Current local filename |
|---|---|---|---|
| `20261106121210` | `calendar_publication` | `20261106121210_calendar_publication.sql` | `20261106121210_calendar_publication.sql` |
| `20261106141103` | `team_schedule_publication` | `20261106141103_team_schedule_publication.sql` | `20261106141103_team_schedule_publication.sql` |
| `20261106142758` | `reviewed_publication_only` | `20261106142758_reviewed_publication_only.sql` | `20261106142758_reviewed_publication_only.sql` |
| `20261106143347` | `isolated_game_publication` | `20261106143347_isolated_game_publication.sql` | `20261106143347_isolated_game_publication.sql` |
| `20261106145712` | `member_schools` | `20261106145712_member_schools.sql` | `20261106145712_member_schools.sql` |
| `20261106145714` | `publication_updates` | `20261106145714_publication_updates.sql` | `20261106145714_publication_updates.sql` |
| `20261106145716` | `staff_access_management` | `20261106145716_staff_access_management.sql` | `20261106145716_staff_access_management.sql` |
| `20261106151041` | `approved_update_history` | `20261106151041_approved_update_history.sql` | `20261106151041_approved_update_history.sql` |
| `20261110011805` | `conference_tournaments` | `20261110011805_conference_tournaments.sql` | `20261110011805_conference_tournaments.sql` |
| `20261110012121` | `tournament_validation` | `20261110012121_tournament_validation.sql` | `20261110012121_tournament_validation.sql` |
| `20261110012243` | `tournament_inactive_schedules` | `20261110012243_tournament_inactive_schedules.sql` | `20261110012243_tournament_inactive_schedules.sql` |
| `20261110012920` | `tournament_date_integrity` | `20261110012920_tournament_date_integrity.sql` | `20261110012920_tournament_date_integrity.sql` |
| `20261110013914` | `tournament_school_updates` | `20261110013914_tournament_school_updates.sql` | `20261110013914_tournament_school_updates.sql` |
| `20261110014953` | `tournament_eastern_windows` | `20261110014953_tournament_eastern_windows.sql` | `20261110014953_tournament_eastern_windows.sql` |
| `20261110015540` | `tournament_calendar_instants` | `20261110015540_tournament_calendar_instants.sql` | `20261110015540_tournament_calendar_instants.sql` |
| `20261113005221` | `delete_staff_game` | `20261113005221_delete_staff_game.sql` | `20261113005221_delete_staff_game.sql` |
| `20261113005231` | `post_on_save` | `20261113005231_post_on_save.sql` | `20261113005231_post_on_save.sql` |
| `20261113021729` | `school_venues` | `20261113021729_school_venues.sql` | `20261113021729_school_venues.sql` |
| `20261114120347` | `conference_documents` | `20261114120347_conference_documents.sql` | `20261114120347_conference_documents.sql` |
| `20261115150220` | `school_social_accounts` | `20261115150220_school_social_accounts.sql` | `20261115150220_school_social_accounts.sql` |
| `20261116010436` | `early_dismissal` | `20261116010436_early_dismissal.sql` | `20261116010436_early_dismissal.sql` |
| `20261116010443` | `game_time_tbd` | `20261116010443_game_time_tbd.sql` | `20261116010443_game_time_tbd.sql` |
| `20261116010502` | `opponent_directory` | `20261116010502_opponent_directory.sql` | `20261116010502_opponent_directory.sql` |
| `20261117020828` | `moved_game_notes` | `20261117020828_moved_game_notes.sql` | `20261117020828_moved_game_notes.sql` |
| `20261117023849` | `multiple_social_accounts` | `20261117023849_multiple_social_accounts.sql` | `20261117023849_multiple_social_accounts.sql` |
| `20261117031427` | `staff_team_removal` | `20261117031427_staff_team_removal.sql` | `20261117031427_staff_team_removal.sql` |
| `20261118025903` | `private_opponents` | `20261118025903_private_opponents.sql` | `20261118025903_private_opponents.sql` |
| `20261202112127` | `one_school_listings` | `20261202112127_one_school_listings.sql` | `20261202112127_one_school_listings.sql` |
| `20261202112147` | `offsite_venues` | `20261202112147_offsite_venues.sql` | `20261202112147_offsite_venues.sql` |

This mapping is based on the exact recorded migration names and the repository filenames. Supabase's history tool exposes the applied name and version, not a SQL checksum. Do not rerun any migration in this table. The version alignment avoids treating these 29 applied migrations as new by filename.

## Remaining local migrations

These 13 files have no matching entry in the remote ledger. Do not run a blanket `supabase db push`; assess each file before any DDL.

| Local file | Current evidence | Status |
|---|---|---|
| `20261105000100_staff_sign_in.sql` | Core tables, invitation function and RLS policies are present in the current schema; there is no ledger entry. | Existing baseline with an unrecorded history entry. Repair history only after reviewing the full expected effects. |
| `20261105000200_staff_schedules.sql` | Core schedule tables, policies, helper and save function are present; later migrations changed the save function. | Existing baseline with an unrecorded history entry. Repair history only after reviewing the full expected effects. |
| `20261105000300_transportation_contacts.sql` | The transportation contact table and school-specific policy are present; there is no ledger entry. | Existing baseline with an unrecorded history entry. Repair history only after reviewing the full expected effects. |
| `20261106000100_school_branding.sql` | The branding columns and logo bucket were absent in the November 16 security review. | Not applied; do not mark applied. |
| `20261107000100_schedule_tools.sql` | `bus_confirmed` and `game_link_status` are present, but the current save function includes later changes and there is no ledger entry. | Partially represented or separately applied; do not reapply or mark applied until compared. |
| `20261108000100_coach_emails.sql` | Coach and outbox tables/functions are absent from the current schema. | Not applied; draft. |
| `20261122000100_transportation_contacts_multiple.sql` | The current contacts table still uses `school_id` as its primary key. | Not applied; it replaces the existing table, so review before use. |
| `20261126000100_tournament_info.sql` | File identifies itself as a draft and says it was not applied or tested. | Not applied; draft. |
| `20261128000100_saved_rules_links.sql` | File identifies itself as a draft and says it was not applied or tested. | Not applied; draft. |
| `20261210000100_website_pages.sql` | The `site_pages` tables and related functions are absent. | Not applied; pending. |
| `20261211000100_division_pages.sql` | Depends on the website pages migration. | Not applied; pending. |
| `20261212000100_tournament_pages.sql` | Depends on the website pages and divisions migrations. | Not applied; pending. |
| `20261213000100_school_live_streams.sql` | The `school_live_streams` table is absent. | Not applied; pending. |

## Final history-only repair still needed

The three November 5 baseline files have their core objects in the database but lack remote history rows. Supabase's documented `migration repair` command changes only the migration tracking table; it does not run the migration SQL. The connected tools in this workspace can read migration history but do not provide that repair operation, and the Supabase CLI is not installed here. After confirming each file's full effect against the project, run these from the repository root in an authenticated Supabase CLI session:

```sh
supabase link --project-ref jrtcyihpdrcnhxgproyw
supabase migration repair --status applied 20261105000100 --remote
supabase migration repair --status applied 20261105000200 --remote
supabase migration repair --status applied 20261105000300 --remote
supabase migration list --remote
```

Do not repair `schedule_tools` until its full SQL and grants are compared with the live objects. Leave the other local-only files pending until a specific migration is reviewed and approved. Do not infer that a migration is safe to run from its filename or an object name alone.
