# Supabase migration catch-up plan

Prepared December 5, 2026, after Greg's morning repair of the three baseline versions ([record](migration-history-repair.md)). ## Outcome (December 5, 2026, about 11:26 AM ET)

Greg approved finishing the catch-up on the existing database and setting up a development project before launch instead (it holds only demo data before launch; Supabase also refused a new free project because Greg's account already has two active free projects). Done through the Supabase connector:

- **Step 0:** the read-only check matched this plan: 32 recorded versions, no Group B tables, and live `game_link_status` and `save_staff_game` bodies identical (whitespace aside) to the `opponent_directory` versions, with matching grants.
- **Rehearsal:** the four Group B migrations ran together inside one transaction that was forced to roll back (3 tables and 6 functions created, then nothing left behind).
- **Step 3:** the four were applied with the MCP `apply_migration` tool, which recorded its own versions. The files were renamed to those versions; their SQL is unchanged:

| Old filename | Recorded version |
|---|---|
| `20261210000100_website_pages` | `20261205162537` |
| `20261211000100_division_pages` | `20261205162544` |
| `20261212000100_tournament_pages` | `20261205162552` |
| `20261213000100_school_live_streams` | `20261205162601` |

- **Step 2:** `20261107000100 schedule_tools` was recorded as applied with a history-only row (no SQL re-run).
- **Checks:** a signed-out visitor can read published pages (none yet, so the built-in text shows) and live stream links (none yet); drafts and the tables themselves stay closed to them. The four Group B files and every recorded version now match, so remote history and `supabase/migrations/` agree (37 versions). The five drafts stay in `supabase/drafts/`.

Still to do by hand: click through the staff Website updates, Divisions, Tournaments and Live stream tabs (step 4).

The rest of this document is the plan as written before these steps.

**Production:** ShoreConfNJSite (`jrtcyihpdrcnhxgproyw`) backs the live website. It is not test or staging.

## Where things stand

The remote history holds 32 versions (29 aligned by filename, plus the three baselines repaired this morning). Ten local files have no remote entry. They fall into three groups:

| Group | Files | What they are |
|---|---|---|
| A. Already in the database, not recorded | `20261107000100_schedule_tools` | `bus_confirmed` and `game_link_status` exist live. Its copy of `save_staff_game` is older than the live one, which later migrations replaced. |
| B. Code merged, migration not run | `20261205162537_website_pages`, `20261205162544_division_pages`, `20261205162552_tournament_pages`, `20261205162601_school_live_streams` | Website updates, Divisions, Tournaments and Live stream link. The staff tabs and public pages are on `main` but their tables and functions don't exist yet, so these features can't save. |
| C. Drafts or features not started | `20261106000100_school_branding`, `20261108000100_coach_emails`, `20261122000100_transportation_contacts_multiple`, `20261126000100_tournament_info`, `20261128000100_saved_rules_links` | Not applied. Several are marked draft in the file itself. |

This plan relies on this morning's records in Git. The live project could not be read from the sandbox that wrote it (its network policy blocks `supabase.co`), so step 0 re-checks it.

## Problems to avoid

1. **Two Group C files would undo live behavior.** `schedule_tools` and `coach_emails` both carry a full `create or replace` of `save_staff_game` written before post-on-save, game time TBD, early dismissal and the opponent directory. Running either one would roll the live game saver back by weeks. Neither can be run as written.
2. **`supabase db push` will stop on old-dated files.** Six pending files are dated before the newest remote version (`20261202112147`). The CLI refuses to insert them out of order unless `--include-all` is given, and `--include-all` would also run the drafts. Never use `--include-all` here.
3. **The MCP `apply_migration` tool records its own timestamp.** It stamps the run with the current time, not the filename's version. That is how the 29-file mismatch happened. Apply migrations with the CLI, or rename the file to the recorded version straight after.
4. **The four Group B files are dated December 10–13.** Any migration someone creates this week (dated December 5–9) will sort before them. Apply Group B before anyone adds a new migration, or give the Group B files today's timestamps first (then update `tests/live-stream.test.mjs`, which reads the live stream file by name).

## Recommendation on a development project

Create one first. The Free plan allows two active projects per organization and production is the only one, so a second costs nothing. Free projects pause after a week without use; resume it from the dashboard when needed.

Use it to:

- Replay the 32 recorded migrations in order, then compare its schema with production (`supabase db dump --schema-only` from each, then diff). Any difference means the repository doesn't fully describe production, which is worth knowing before adding more.
- Rehearse each Group B migration and click through the matching staff tab against it before production.

Point the dev project at its own MCP server name (for example `supabase-shoreconf-development`) so no agent mixes the two up. If setting it up today is too much, Group B can still go ahead on production with the per-file checks below; the dev project mostly pays off for the larger Group C work later.

## Steps

### 0. Re-check live state (read-only, anyone)

- `supabase migration list --remote=jrtcyihpdrcnhxgproyw`: expect 32 matched versions and exactly the ten local-only files above.
- Through the MCP server, confirm: `site_pages`, `site_page_versions` and `school_live_streams` don't exist; `transportation.bus_confirmed` and `public.game_link_status(text)` do; `schools` has no `primary_color`.
- Stop and update this plan if anything differs, for example if Codex applied something this morning.

### 1. Move Group C out of the migrations folder (done in this pull request, no database change)

The five Group C files now live in `supabase/drafts/`, with a [README](../supabase/drafts/README.md). That keeps them out of `db push`, stops an agent from running them by accident, and leaves only real pending work in `supabase/migrations/`. When a draft is approved later, rewrite it against the live functions (especially `save_staff_game`), give it a new timestamp and move it back. No test reads these five files, so the move needs no test changes.

### 2. Record `schedule_tools` as applied (history only, needs Greg)

Everything this file did has since been redone by recorded migrations, so compare live objects with the latest recorded definition, not with this file:

- `transportation.bus_confirmed`: also added (`if not exists`) by `20261113005231_post_on_save`. Expect boolean, not null, default false.
- `game_link_status(text)`: replaced by `20261116010443_game_time_tbd` and then `20261116010502_opponent_directory` (null start times, directory opponents, AD-account checks). Compare the live body, `security definer`, `search_path` and grants with the `opponent_directory` version.
- `save_staff_game(jsonb)`: replaced several times; the latest is also in `opponent_directory`. That version doesn't write `bus_confirmed` and no page sends it, so nothing is lost.

If live matches those latest versions:

```sh
supabase migration repair 20261107000100 --status applied --remote=jrtcyihpdrcnhxgproyw
supabase migration list --remote=jrtcyihpdrcnhxgproyw
```

If they don't match, the drift is in a recorded migration, not this one: stop and investigate before recording anything.

### 3. Apply Group B (runs SQL on production, needs Greg)

Order matters: website pages, then divisions, then tournaments. Live streams is independent. Each file depends only on functions already live (`can_manage_documents`, `verified_staff_email`, `can_manage_social`).

1. Rehearse on the dev project if it exists.
2. `supabase db push --dry-run`: it must list exactly these four files and nothing else (step 1 makes that true).
3. `supabase db push` with each confirmation read, not auto-accepted.
4. `supabase migration list`: the four versions now show on both sides.

### 4. Check the features

- Information page and school pages still load for a signed-out visitor, with the built-in About, Divisions and Tournaments content.
- In the staff view as a conference admin: save an About draft, publish it, restore a version, then restore the original text.
- Divisions and Tournaments tabs: save and discard a draft.
- Live stream link: save one for Colts Neck, see the button on `school.html?school=colts-neck`, remove it. Confirm a test AD can't set another school's link.

### Undo

If a Group B migration has to come out, write a new migration that drops what it added (`site_page_versions`, `site_pages` and their functions; or `school_live_streams`) and run it the same way. Don't delete history entries by hand.

## What Greg decides

1. Whether to create the development project before step 3.
2. Approval of step 1 (pull request).
3. Approval of step 2 (one history-only repair).
4. Approval of step 3 (four migrations on production).
