# Baseline migration-history repair — completed and verified

Prepared December 5, 2026 from the completed read-only audit. Greg subsequently authorized only the three baseline history repairs below and the CLI history check afterward. No migration SQL replay, database push or other repair is authorized.

## Target and audit conclusion

**ShoreConfNJSite (`jrtcyihpdrcnhxgproyw`) is the production database backing the live Shore Conference website.** It is not test or staging. Use a separate local/test environment for development and fixtures.

The completed audit supports marking these baseline versions as applied: their complete intended changes are present, with later replacements accounted for. This is current-state evidence, not proof of the original execution date. None of these versions was recorded in the remote history at the audit checkpoint.

| Version | Baseline | Audit evidence |
| --- | --- | --- |
| `20261105000100` | [Staff sign-in](../supabase/migrations/20261105000100_staff_sign_in.sql) | School/user structure and constraints, RLS policies, table/schema/function permissions, complete invitation/verified-email function bodies and settings, and all three school seeds match. |
| `20261105000200` | [Staff schedules](../supabase/migrations/20261105000200_staff_schedules.sql) | Team/game/transport structure, ownership constraints, index, RLS and grants match. Schedule-access helper matches fully; current saver matches the recorded newer opponent-directory definition. Recorded later migrations explain optional start time and added deletion permissions. |
| `20261105000300` | [Transportation contacts](../supabase/migrations/20261105000300_transportation_contacts.sql) | Complete table definition, email validation, keys, RLS policy and authenticated-only permissions match. |

## CLI and exact authorized commands

`Get-Command supabase` and `where.exe supabase` initially found no CLI on PATH. The official CLI 3.5.0 Windows archive was subsequently downloaded to a temporary tools folder and verified against the release checksum. Its local `migration repair --help` and `migration list --help` confirm `--status applied` and `--remote=<project-ref>`, consistent with the [official repair reference](https://supabase.com/docs/reference/cli/supabase-migration-repair). No project dependency or persistent PATH setting was added.

**Executed successfully with Greg's authorization.** These commands target production directly, not a cached project link. They deliberately omit automatic confirmation.

```powershell
supabase migration repair 20261105000100 --status applied --remote=jrtcyihpdrcnhxgproyw
supabase migration repair 20261105000200 --status applied --remote=jrtcyihpdrcnhxgproyw
supabase migration repair 20261105000300 --status applied --remote=jrtcyihpdrcnhxgproyw
```

Repair records the versions in Supabase's migration history; it does not execute their migration SQL. No SQL migration replay or database push is part of this preparation.

## Execution checkpoint

The initial CLI access check failed with `AccessTokenRequiredError`; no repair ran during that attempt. Greg subsequently completed private CLI sign-in. No token or database password was copied into the repository or chat. Authorization remained limited to the three versions above.

After the authenticated repairs succeeded, the required verification command ran successfully:

```powershell
supabase migration list --remote=jrtcyihpdrcnhxgproyw
```

CLI 3.5.0 reported `Repaired migration history: [version] => applied` and exited successfully for each baseline, in the order listed above. Each production confirmation named ShoreConfNJSite (`jrtcyihpdrcnhxgproyw`). Interactive text output was selected with `--output-format text --agent no`; each individual confirmation was accepted without an automatic-confirmation flag.

The post-repair list exited successfully and showed:

| Local | Remote |
| --- | --- |
| `20261105000100` | `20261105000100` |
| `20261105000200` | `20261105000200` |
| `20261105000300` | `20261105000300` |

Only these three baseline versions were repaired. No migration SQL was replayed, no database push ran, and no application records or schema were changed by a migration. Direct SQL history writes were not used.

`20261107000100_schedule_tools` was excluded and still had no Remote entry in the post-repair list. Its historical provenance and superseded behavior remain a separate review; the presence of its objects alone does not establish complete application. No other history discrepancies are in scope here.

## Documentation changed in this preparation

Production identity and development separation were corrected without changing SQL files, application configuration or recorded verification results:

- Project instructions: [AGENTS.md](../AGENTS.md), [README.md](../README.md), [rebuild plan](rebuild-plan.md).
- Current setup and feature handoffs: [staff sign-in](staff-sign-in.md), [browser security](browser-security.md), [calendar subscriptions](calendar-subscriptions.md), [live stream links](live-stream-links.md), [posting on save](posting-on-save.md), [schedule tools](schedule-tools.md), [school directory access](school-directory-access.md), [social media](social-media.md), [team publishing](team-publishing.md), [tournaments](tournaments-design.md).
- Historical reports: [presentation health check](presentation-health-check-2026-12-01.md), [security baseline](security-baseline.md).
- Historical plans, with superseding environment corrections: [calendar subscriptions](superpowers/plans/2026-11-06-calendar-subscriptions.md), [team publishing](superpowers/plans/2026-11-06-team-publishing.md), [security hardening](superpowers/plans/2026-11-16-security-hardening.md).
- This new [migration-history repair preparation](migration-history-repair.md).

The 19-file documentation diff was reviewed, passed `git diff --check`, and was committed as `aca3e41`. Follow-up `564bda1` recorded the successful authorized repairs and CLI history verification. No tests or migration SQL were run. Publication is tracked in Git history; publishing this record does not apply migration SQL.
