# Shore Conference presentation health check

## December 2 demo schedule removal

At Greg's explicit request, removed **727 fictional saved games**, **724 public copies**, their transportation, **83 emptied team-season publications**, and related demo change history from `jrtcyihpdrcnhxgproyw`. Selection used the explicit DEMO ONLY / DEMO VENUE markers, exact matches against the original November 6 sample seed, and the identified Colts Neck sample whose time had been edited. This included seven old Shore Regional prototype games; it did not remove Alexa's imported schedule.

The cleanup ran in one transaction with before/after equality assertions protecting all non-target saved and published game rows. Recovery data is in the ignored local `artifacts/demo-cleanup-2026-12-02/recovery.json`; it contains the selected rows, not account credentials. School directory entries, staff access, venues, and team definitions were retained. No demo tournaments existed.

Fresh HTTP checks: Shore Regional school JSON has **119 real games**, conference JSON has **27 eligible Shore Regional games**, Marlboro has zero public games, and conference ICS contains no demo markers. The broader school calendar includes games that do not meet conference listing rules. Local fictional test fixtures remain available for automated tests; they are not loaded into the connected database by normal page use. Earlier counts below describe the audit/deployment before this cleanup.

## December 2 approved deployment update

Greg approved Alexa's required hosted updates on December 2. The earlier findings below remain the historical December 1 audit, not current deployment status.

- Applied `one_school_listings` to the production project ShoreConfNJSite (`jrtcyihpdrcnhxgproyw`); remote migration version `20261202112127`. All 48 school records in the schedule response now include `on_platform`.
- Deployed public-calendar **version 10**, ACTIVE, keeping existing public access (`verify_jwt=false`). Downloaded deployed files match all three reviewed local source files after newline normalization. Includes the reviewed inactive-school matching correction and preserved DEMO labels.
- Applied `offsite_venues`, remote migration version `20261202112147`. Saved Shore Regional's existing **Jewish Community Center - Deal** venue with `needs_bus=true`; a fresh database read and public venue API GET confirm the flag persists.
- Conference JSON/ICS return HTTP 200: **136** total events, **134 Listed by**, **2 Matched**, no conference transportation fields. Shore Regional conference JSON has **30** events (**28 Listed by**, **2 Matched**), versus three before deployment. Shore Regional school JSON still has **123** events. The overall conference count fell from 308 because old public entries from schools without AD accounts no longer qualify as matches. No game records were changed.
- Hosted browser list rows show **Listed by Shore Regional**. The event dialog source line was checked. The venue screen already uses the installed column, but a real invited staff save was not exercised; authenticated end-to-end rehearsal remains outstanding.
- Existing posting-on-save remains installed and was not reapplied. Current venue RLS remains enabled with school-specific insert/update/delete permissions. The security advisor reports the existing findings; neither new wrapper appears as a new flagged privileged function.
- Fresh local suite: **333 tests pass**. No Git commit, push, merge, website snapshot publication, branding setup, website-page migrations, historical game rewrites, or bulk posting was performed. The earlier local CSS fix and report remain in the working tree for later release coordination.
- Recovery copies of version 9 and a schedule-reader restoration script are saved under the ignored local `artifacts/alexa-deployment-2026-12-02/` directory. No secret values were saved. Off-site recovery can clear the one venue flag; keep the additive column rather than dropping stored venue settings.

Existing game location variants still require the owning AD's review: selecting the saved venue enables automatic off-site detection; the deployment did not rename or repost games. Priorities 2 through 5 remain for the next pass.

Checked December 1, 2026, Eastern time. **Not ready for the complete live demonstration.** Public browsing is available, but one-school listings, saved off-site flags, Website updates and Divisions editing have deployment gaps. No remote changes were made.

## Scope and safeguards

Environment correction, December 5: ShoreConfNJSite (`jrtcyihpdrcnhxgproyw`) is the production database backing the live website, not test or staging. It was reported ACTIVE_HEALTHY at the audit checkpoint. Earlier test labels were incorrect. Development and fixtures require a separate local/test environment; production changes require Greg's explicit authorization. Dated results below remain historical, not a fresh audit.

The checkout started clean at `59046f6`, with no uncommitted Alexa work. Fixes remain uncommitted on `fix/presentation-health-check`. No reset, commit, push, merge, migration, function deployment, remote data edit, or remote configuration change was performed. Remote checks used metadata, SELECT queries, existing read-only schedule functions, and public HTTP GETs. Database fixture tests were not run because they write even when rolled back.

GitHub main advanced to `1305e60` (PR #48, Boys Swimming). Its history was fetched and reviewed without merging it into this checkout. Its sport tests were run from a temporary extracted copy. Do not publish an older complete checkout over that update.

## Alexa's email

| Item | Confirmed status and evidence | Remaining action and limits |
| --- | --- | --- |
| 1. One-school listings, #31 | [Migration](../supabase/migrations/20261202112127_one_school_listings.sql) exists locally. Remote migration history has no one_school_listings entry; the current read_published_schedule definition lacks on_platform; its renamed private helper is absent. The migration wraps the existing schedule reader and adds a Boolean derived from AD accounts. Despite the header's read-only description, applying it changes database functions. | Apply the reviewed migration only after Greg approves the target. It applies only to conference-member opponents without AD accounts, with a posted game and start time; it does not admit every outside opponent. Then deploy the function. No other database project was inspected. |
| 2. public-calendar | Management API lists ACTIVE version 9, updated 2026-11-17 03:39:02 UTC, JWT verification disabled as intended for public feeds. Downloaded source comparison confirms index.ts and handler.mjs match locally after newline normalization, but calendar.mjs lacks one-school handling and listed_by/matched properties. Local [calendar function](../supabase/functions/public-calendar/calendar.mjs) supplies them; [browser calendar](../js/calendar.js) renders the quiet lines in list rows and dialogs. Hosted browser code matches locally. HTTP 200 conference JSON currently has 308 events and no listed_by/matched flags. | Deploy the reviewed three function files after the migration. Verify with list_edge_functions plus get_edge_function source comparison, then JSON, ICS, and visible list/dialog checks. An ACTIVE status alone does not identify the correct code. |
| 3. Off-site venues, #34 and #35 | [Migration](../supabase/migrations/20261202112147_offsite_venues.sql) exists. No offsite_venues history entry; information_schema confirms school_venues.needs_bus is absent. Hosted [venue controller](../js/staff-venues.js) matches local: it falls back to older columns, disables the add checkbox and explains the missing update, and hides existing-row checkboxes. Its save path writes needs_bus once available. | Apply only after approval, then follow the JCC steps below. Persisting the flag could not be tested without a database change. Existing venue permissions still govern the new field. |
| 4. Save posts immediately | [Migration](../supabase/migrations/20261113005231_post_on_save.sql) exists. Remote history records post_on_save as 20261113005231, not the local filename's timestamp. Current post_saved_game exists, and current save_staff_game and delete_staff_game call it. Later save changes retain opponent-directory and early-dismissal handling. [Browser posting fallback](../js/staff-publication.js) reviews saved games, posts eligible changes, retries stale reviews once, and reports held/failed posting. | Do not reapply this old migration: it is installed, and replaying it can replace later save behavior. Inspect held/changed Shore Regional rows with Greg or the AD; do not post them automatically. The history of those rows remains unconfirmed. |
| 5. Live access | The ShoreConf Site connector can inspect this project; direct public JSON and ICS requests return HTTP 200. Migration history, function source and schema were retrieved successfully. | No domain allowance is needed in this environment. If Alexa's separate environment still blocks the domain, allow jrtcyihpdrcnhxgproyw.supabase.co in that environment's settings; do not bypass the restriction. ShoreConfNJSite is production; no separate local/test project was inspected. |


## Shore Regional evidence

There are 126 saved games, 123 public copies, and ten posted team/season records. All 123 public copies belong to current publications, and the school JSON and ICS endpoints each return 123 events. Three saved games have no public copy; three other games differ from their public copies. No cause or editing history for these six discrepancies was established.

Of the 123 posted games:

- Three appear on the current conference endpoint: two have reciprocal entries from an active opponent, and one from an opponent without AD access.
- Another 27 have a conference-member opponent without an AD account and no reciprocal entry. They have start times. The missing one-school migration and function deployment explain these exclusions under the intended rule.
- Three have an active member opponent but no exact reciprocal entry.
- Ninety have no opponent_school_id or opponent_directory_slug. A name in free text cannot identify a conference member reliably; do not automatically rewrite these records. One also has a TBD time.

The old schools.schedule_published flag is false for Shore Regional, but the schedule reader correctly derives true from team publications. Changing that old flag is not an evidence-based fix.

## JCC Deal after an approved database update

The saved Shore Regional venue is **Jewish Community Center - Deal**, rather than literally JCC Deal.

1. Refresh the staff page after the off-site migration is installed.
2. Select Shore Regional using an account allowed to edit its venues. Open School settings, then Venues.
3. Find Jewish Community Center - Deal, tick **Off-site, needs a bus**, then choose that row's **Save** button, which appears after the checkbox changes.
4. Confirm the off-site success message and **Off-site · bus** tag. Refresh again and confirm the checkbox remains checked.
5. Open an approved home game and select this exact saved venue from its dropdown. Confirm **This home game needs a bus (off-site venue)** is checked and the bus fields appear. Enter the actual times and save only when authorized to post that change.

Eight saved games currently use **Jewish Community Center; Deal NJ**, and another uses **wish Community Center; Deal NJ**. Venue lookup ignores case and outer spaces, but not punctuation or a different name. Ticking the venue will not update those games or automatically recognize those variants. Greg/AD must review each affected game and select the saved venue. No names or games were changed in this check.

## Checks and demo coverage

- Node 24.16.0: existing CI command, `node --test tests/*.test.mjs`, passes **333 tests**, zero failures/skips. Four new calendar regression tests were observed failing before the fix and passing afterward.
- JavaScript syntax checks pass for **56** files in the browser, data, and function directories. `git diff --check` passes.
- There is no application build step, npm manifest, configured linter, or separate type-check command. Deno is unavailable, so the Edge entrypoints were not Deno-type-checked.
- **258** local references in root HTML files resolve. This is not a complete external-link or dynamic-link audit.
- Fictional staff preview passes **69 checks at 1024px and 69 at 390px**, no script errors. Coverage includes game editor team fields, TBD times, quick game/bus edits with stubbed saving and email, roles, settings tabs and keyboard-friendly controls, social account management, and Website updates UI.
- Unit tests cover publication fallback, stale review, held teams, venue setup failure, off-site flag payloads, matching, cancellation/postponement, import validation, feed identities, and transportation exclusion. They do not prove hosted writes.
- Hosted sign-in page renders Google and email-link options; public Auth settings report both providers enabled. An invited sign-in, OAuth return, uninvited refusal, cross-school write denial and logout were not exercised with real accounts. No email was sent.
- Hosted conference calendar renders at 390px without page overflow, with 61 events in the displayed December view. Its full JSON has 308 events and no transportation fields. Shore Regional's displayed December view has 44 events; its full feed has 123.
- Hosted Information/Divisions renders built-in data despite read_site_page HTTP 404 responses. Color lookup returns HTTP 400 because branding columns are absent; calendar colors fall back to the catalog.
- PR #48's **11 sport tests** pass independently. Hosted Boys Swimming renders 11 meet-record rows with no script errors at 390px. At 320px, three event headers overflow internally; the local CSS fix, injected into that page for verification, removes all three overflows and preserves all 11 native row headers. This browser injection is not a deployment.
- No complete hosted save-to-public-calendar journey, real off-site save, or calendar-app refresh was claimed verified. Historical sports results were not re-researched against all original documents.

## Local fixes

1. [calendar.mjs](../supabase/functions/public-calendar/calendar.mjs): schools explicitly marked off-platform no longer participate in two-school matching. Old saved entries cannot override the active school's listing or cancellation status. The active entry instead receives Listed by; two inactive schools produce no conference event. Missing flags retain the old behavior until the migration is applied.
2. The same file preserves version 9's **[DEMO]** prefix for notes beginning DEMO ONLY:, avoiding accidental removal on redeployment.
3. [calendar-feeds.test.mjs](../tests/calendar-feeds.test.mjs): four behavioral regression tests cover these cases.
4. [sport-page.css](../css/sport-page.css): long meet-record row headers wrap within phone cards. The rule is compatible with the newer PR #48 markup without replacing that work.

## Priorities before the presentation

1. **Blocker for promised features:** deploy one-school listing metadata/function and off-site venue column after approval. The site cannot demonstrate those hosted behaviors today.
2. **Blocker for website editing or branding demonstrations:** site_pages and its RPCs are missing, as are school branding columns and the school-logos bucket. About and Divisions editors cannot save; logos/colors cannot be saved. Keep these out of the live script until separately verified.
3. **Data review:** use known demo games; review the six Shore Regional publication discrepancies, unlinked opponent names, and JCC location variants. Reclassifying historical entries can change conference totals substantially, especially where schools no longer have AD accounts.
4. **Release coordination:** integrate these small fixes with current main, including PR #48. Preserve Alexa's latest swimming work. Do not deploy this branch as a replacement snapshot of the whole website.
5. **Access rehearsal:** complete invited Google/email login and a safe save-to-public check using authorized test fixtures before presentation day. A visible login button is not proof of sign-in.
6. **Security follow-up:** all current public tables have RLS enabled. Supabase reports no critical issues at the warning-or-higher filter, but reports [privileged function execution grants](https://supabase.com/docs/guides/database/database-linter?lint=0029_authenticated_security_definer_function_executable), the platform [anonymous event-trigger grant](https://supabase.com/docs/guides/database/database-linter?lint=0028_anon_security_definer_function_executable), [disabled leaked-password protection](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection), and [overlapping policies](https://supabase.com/docs/guides/database/database-linter?lint=0006_multiple_permissive_policies). These require targeted review; the warnings alone do not prove unauthorized data access. Current write permissions were not penetration-tested.

## Approval-only hosted change sequence

Nothing below was performed during the December 1 review. ShoreConfNJSite (**jrtcyihpdrcnhxgproyw**) is production; these historical proposals require Greg's explicit approval before action. A separate local/test environment must be identified for migration rehearsal and fixture checks.

1. Record current migration history, download public-calendar version 9 source, and save the existing read_published_schedule definition and grants. Prepare a recovery script before touching its wrapper. Integrate the local fixes with main and rerun checks. Do not use a blanket database push: remote versions differ from local filenames, and some local versions are duplicated.
2. Apply exactly [20261202112127_one_school_listings.sql](../supabase/migrations/20261202112127_one_school_listings.sql), once, as one transaction. Expected effect: adds on_platform to the schedule reader without changing game rows. Risks: wrapper/grant mistakes can interrupt public reads; it is not safe to blindly rerun its rename. Verify the reader still returns the old fields plus platform flags. Recovery: roll back an uncommitted failure; after commit, restore the captured function layout/grants through the prepared script. Existing version 9 can continue serving while deployment is assessed.
3. Deploy **public-calendar** from the reviewed [index.ts](../supabase/functions/public-calendar/index.ts), [handler.mjs](../supabase/functions/public-calendar/handler.mjs), and [calendar.mjs](../supabase/functions/public-calendar/calendar.mjs). Keep existing server secrets unchanged and JWT verification disabled, matching [config.toml](../supabase/config.toml). Expected effect: one-school entries and Listed by/Matched metadata in JSON, plus Listed by in ICS. Risks: public event counts and conference subscription IDs can change when a match becomes a one-school listing. Verify version and downloaded source, JSON/ICS, [DEMO] labels, and no conference bus data. Recovery: redeploy saved version 9 source; the extra metadata can remain unused while investigating.
4. Apply exactly [20261202112147_offsite_venues.sql](../supabase/migrations/20261202112147_offsite_venues.sql). Expected effect: adds needs_bus, default false; existing venues are not automatically made off-site. Verify the column and current per-school venue permissions. Then Greg can follow the JCC steps. Risk: staff edits post immediately when games are saved, and differently named existing games need review. Recovery: reverse only explicitly approved venue/game edits after review; keep the additive column rather than dropping saved flags.
5. Only if website editing is in the presentation, approve and apply [20261210000100_website_pages.sql](../supabase/migrations/20261210000100_website_pages.sql), then [20261211000100_division_pages.sql](../supabase/migrations/20261211000100_division_pages.sql). Expected effect: private drafts, published content and versions, then Divisions support. Risks: incorrect publication changes public information; these are not all idempotent scripts. Validate permissions on disposable test fixtures first. Recovery: restore an earlier published version when available, or restore the prior frontend while retaining stored content. Branding needs a separate reviewed setup; do not apply its older migration blindly.
6. **Do not reapply post_on_save. Do not automatically publish or edit Shore Regional records.** Review specific affected rows with Greg and the owning AD before any record change.

## Presentation smoke test

- Open Home, Schools, Information, a saved document and Boys Swimming on the actual presentation browser and a phone.
- Sign in with an invited account; confirm its school and role. Check sign-out and a non-invited account during rehearsal.
- Use authorized fictional test fixtures. Select an existing team, save a game, and confirm the public school page and ICS show the saved time after refresh.
- Demonstrate one active-school match once, then one off-platform member opponent with Listed by. Verify nonmembers and TBD games do not enter the conference view.
- Select the saved JCC venue for a home game; confirm bus fields, save, and check bus details only on the owning school view/feed.
- Change a test game to Postponed or Canceled and confirm public status. Do not edit real games during the presentation.
- Test school/sport filters, Today, list/month views, event details and subscription link. A calendar app may refresh later than the website.
- If presenting Website updates, verify a private draft stays private and only an explicit publish changes the public page. Otherwise omit editing features with missing setup.
- Keep the fictional local preview available as a fallback and clearly identify it as a preview. Verify the chosen demo dates and maintain [DEMO] labels.
