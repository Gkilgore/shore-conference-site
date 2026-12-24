# Supabase migration history reconciliation

**Project:** `ShoreConfNJSite` (`jrtcyihpdrcnhxgproyw`), the production database backing the live website.
**Reviewed:** December 5, 2026.

## Applied migrations

At the filename-reconciliation checkpoint, the remote ledger contained 29 entries. Each entry's name matches a local migration filename suffix, but its recorded version differs from the previous local filename. The 29 repository files were renamed to use the remote version IDs; their SQL contents were not changed. No database migration was run during that reconciliation. A subsequent authorized history-only repair added the three verified baseline entries, bringing the recorded total to 32; see the [completion record](migration-history-repair.md).

| Remote version | Migration | Previous local filename | Current local filename |
|---|---|---|---|
| `20261106121210` | `calendar_publication` | `20261110000100_calendar_publication.sql` | `20261106121210_calendar_publication.sql` |
| `20261106141103` | `team_schedule_publication` | `20261111000100_team_schedule_publication.sql` | `20261106141103_team_schedule_publication.sql` |
| `20261106142758` | `reviewed_publication_only` | `20261112000100_reviewed_publication_only.sql` | `20261106142758_reviewed_publication_only.sql` |
| `20261106143347` | `isolated_game_publication` | `20261113000100_isolated_game_publication.sql` | `20261106143347_isolated_game_publication.sql` |
| `20261106145712` | `member_schools` | `20261114000100_member_schools.sql` | `20261106145712_member_schools.sql` |
| `20261106145714` | `publication_updates` | `20261115000100_publication_updates.sql` | `20261106145714_publication_updates.sql` |
| `20261106145716` | `staff_access_management` | `20261116000100_staff_access_management.sql` | `20261106145716_staff_access_management.sql` |
| `20261106151041` | `approved_update_history` | `20261117000100_approved_update_history.sql` | `20261106151041_approved_update_history.sql` |
| `20261110011805` | `conference_tournaments` | `20261118000100_conference_tournaments.sql` | `20261110011805_conference_tournaments.sql` |
| `20261110012121` | `tournament_validation` | `20261119000100_tournament_validation.sql` | `20261110012121_tournament_validation.sql` |
| `20261110012243` | `tournament_inactive_schedules` | `20261120000100_tournament_inactive_schedules.sql` | `20261110012243_tournament_inactive_schedules.sql` |
| `20261110012920` | `tournament_date_integrity` | `20261121000100_tournament_date_integrity.sql` | `20261110012920_tournament_date_integrity.sql` |
| `20261110013914` | `tournament_school_updates` | `20261122000100_tournament_school_updates.sql` | `20261110013914_tournament_school_updates.sql` |
| `20261110014953` | `tournament_eastern_windows` | `20261123000100_tournament_eastern_windows.sql` | `20261110014953_tournament_eastern_windows.sql` |
| `20261110015540` | `tournament_calendar_instants` | `20261124000100_tournament_calendar_instants.sql` | `20261110015540_tournament_calendar_instants.sql` |
| `20261113005221` | `delete_staff_game` | `20261125000100_delete_staff_game.sql` | `20261113005221_delete_staff_game.sql` |
| `20261113005231` | `post_on_save` | `20261127000100_post_on_save.sql` | `20261113005231_post_on_save.sql` |
| `20261113021729` | `school_venues` | `20261109000100_school_venues.sql` | `20261113021729_school_venues.sql` |
| `20261114120347` | `conference_documents` | `20261201000100_conference_documents.sql` | `20261114120347_conference_documents.sql` |
| `20261115150220` | `school_social_accounts` | `20261202000100_school_social_accounts.sql` | `20261115150220_school_social_accounts.sql` |
| `20261116010436` | `early_dismissal` | `20261130000100_early_dismissal.sql` | `20261116010436_early_dismissal.sql` |
| `20261116010443` | `game_time_tbd` | `20261113000100_game_time_tbd.sql` | `20261116010443_game_time_tbd.sql` |
| `20261116010502` | `opponent_directory` | `20261203000100_opponent_directory.sql` | `20261116010502_opponent_directory.sql` |
| `20261117020828` | `moved_game_notes` | `20261204000100_moved_game_notes.sql` | `20261117020828_moved_game_notes.sql` |
| `20261117023849` | `multiple_social_accounts` | `20261205000100_multiple_social_accounts.sql` | `20261117023849_multiple_social_accounts.sql` |
| `20261117031427` | `staff_team_removal` | `20261129000100_staff_team_removal.sql` | `20261117031427_staff_team_removal.sql` |
| `20261118025903` | `private_opponents` | `20261206000100_private_opponents.sql` | `20261118025903_private_opponents.sql` |
| `20261202112127` | `one_school_listings` | `20261208000100_one_school_listings.sql` | `20261202112127_one_school_listings.sql` |
| `20261202112147` | `offsite_venues` | `20261209000100_offsite_venues.sql` | `20261202112147_offsite_venues.sql` |

This mapping is based on the exact recorded migration names and repository filenames. Supabase's migration history does not provide a SQL checksum. Do not rerun any migration in this table. The version alignment prevents these 29 entries from appearing as new solely because their filename timestamps differed.

## Remaining local migrations

**Update, December 5, 2026:** all of these are now resolved. `schedule_tools` was recorded as applied, the four website/live-stream files were applied and renamed to their recorded versions, and the five drafts moved to `supabase/drafts/`. See the [catch-up plan](supabase-migration-catch-up-plan.md).

The table below preserves the 13-file review checkpoint before baseline repair. The three baseline versions have since been verified and marked applied; ten files remained without remote entries afterward. Do not run a blanket `supabase db push`; assess each remaining file before DDL.

| Local file | Current evidence | Status |
|---|---|---|
| `20261105000100_staff_sign_in.sql` | Core tables, invitation function and RLS policies are present in the current schema; no ledger entry. | Existing baseline with unrecorded history. Repair history only after reviewing full expected effects. |
| `20261105000200_staff_schedules.sql` | Core schedule tables, policies, helper and save function are present; later migrations changed the save function. | Existing baseline with unrecorded history. Repair history only after reviewing full expected effects. |
| `20261105000300_transportation_contacts.sql` | The transportation contact table and school-specific policy are present; no ledger entry. | Existing baseline with unrecorded history. Repair history only after reviewing full expected effects. |
| `20261106000100_school_branding.sql` | Branding columns and logo bucket were absent in the Nov. 16 security review. | Not applied; do not mark applied. |
| `20261107000100_schedule_tools.sql` | bus_confirmed and game_link_status are present, but the current save function includes later changes and no ledger entry exists. | Partially represented or separately applied; do not reapply or mark applied until compared. |
| `20261108000100_coach_emails.sql` | Coach and outbox tables/functions are absent from the current schema. | Not applied; draft. |
| `20261122000100_transportation_contacts_multiple.sql` | The current contacts table still uses school_id as its primary key. | Never applied. Replaced December 24, 2026 by `20261224140000_transportation_contacts_multiple.sql`, which changes the table in place. |
| `20261126000100_tournament_info.sql` | File identifies itself as a draft and says it was not applied or tested. | Not applied; draft. |
| `20261128000100_saved_rules_links.sql` | File identifies itself as a draft and says it was not applied or tested. | Not applied; draft. |
| `20261210000100_website_pages.sql` | site_pages tables and related functions are absent. | Not applied; pending. |
| `20261211000100_division_pages.sql` | Depends on the website-pages migration. | Not applied; pending. |
| `20261212000100_tournament_pages.sql` | Depends on the website-pages and divisions migrations. | Not applied; pending. |
| `20261213000100_school_live_streams.sql` | school_live_streams table is absent. | Not applied; pending. |

## Baseline history-only repair completed

The completed audit compared each baseline's full intended effects with the remote database, including later replacements, rather than relying on object presence alone. Greg authorized the three repairs, which succeeded through CLI 3.5.0. The post-repair remote list confirmed all three versions. Supabase's `migration repair` command changed only migration history; no migration SQL was run. The commands below are the completed operation record, not instructions to repeat them:

```sh
supabase migration repair 20261105000100 --status applied --remote=jrtcyihpdrcnhxgproyw
supabase migration repair 20261105000200 --status applied --remote=jrtcyihpdrcnhxgproyw
supabase migration repair 20261105000300 --status applied --remote=jrtcyihpdrcnhxgproyw
supabase migration list --remote=jrtcyihpdrcnhxgproyw
```

Do not repair `schedule_tools` until its full SQL and grants are compared with live objects. Leave the other local-only files pending until a specific migration is reviewed and approved. Do not infer that a migration is safe to run from its filename or an object name alone.
