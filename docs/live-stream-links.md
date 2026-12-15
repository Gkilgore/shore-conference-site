# School live stream links

Added December 5, 2026. Each school can save one link to the page where it streams its games, such as its NFHS
Network or YouTube page. Only the link is saved; video stays on the streaming site.

## What visitors see

A **Live stream** link on the school's calendar page (`school.html`), in the side column's link box under Subscribe
and School's Athletic Site. It opens the stream page in a new tab; a link to one YouTube video (starting at its time, such as
`?t=90`), a channel's live stream (`youtube.com/embed/live_stream?channel=…`) or a playlist opens in the site's viewer
instead (`js/outside-links.js`, so the site's window is never taken over). The button shows all the time, not only
on game days, and is hidden when the school has not saved a link.

## Where staff add it

**School settings → Live Stream Link.** Paste the address and choose Save link. Open checks it in a new tab;
Remove takes the button off the school page. A saved change shows on the public page straight away, with no draft
step.

- The school's AD manages its own link. Conference admins and site admins can manage it for every school (the same
  access as Social media, `shore_private.can_manage_social`).
- `js/live-stream-links.js` checks the link: a web address is required, `www.…` is saved as `https://www.…`,
  `http://` becomes `https://`, and anything else (sign-in details, other kinds of links, more than 300 characters) is refused
  with a sentence saying what to fix. The school page checks the saved link again before showing the button.

## Database

`school_live_streams`: one row per school (`school_id`, `url`, `updated_at`). Anyone can read it; only staff with
access can add, change or remove it. Added by `supabase/migrations/20261205162601_school_live_streams.sql`, which
was applied to ShoreConfNJSite (`jrtcyihpdrcnhxgproyw`) on December 5, 2026 with Greg's approval
(see the [catch-up plan](supabase-migration-catch-up-plan.md)).
When the table is absent, the tab says setup is needed and the school page shows no button.
Follow the [database workflow](supabase-agent-workflow.md) for live database work; Greg and Alexa may each execute an approved operation through their own authenticated session.


## Repository investigation and owner handoff — December 5, 2026

Alexa's implementation is already in this checkout (commit `8d90980`, merged in `151bb8f`). It is intentionally
one link per **school**, not a team field. The Teams tab continues to manage reusable sport/gender/level/season
records; school streaming belongs in School settings. No schedule matching, publication or feed change is needed.

The staff form previously used an upsert that included `updated_at`, although the migration grants INSERT only
on `school_id` and `url` and does not permit updating `school_id`. It now uses an explicit insert with those two
columns, or a school-filtered update of `url` and `updated_at`. The database permissions are unchanged: a current,
verified invitation is required for writes; ADs are restricted to their own school, and conference/site admins
retain the same link-management access as Social media. Public visitors can select only `school_id` and `url`,
not the timestamp or private staff/schedule data.

The form waits for its saved value before allowing changes, blocks overlapping saves/removals, and ignores old
responses after a school switch or sign-out. Failed requests restore the controls. Validation messages are tied
to the input, and successful removal returns focus to the input rather than leaving it on a hidden button.
The existing public button uses the shared URL validator, opens in a new tab with an accessible warning, and
stays hidden for missing, invalid or unavailable links.

**Migration order:** inspect the target's migration history first; do not infer applied status from
filenames or comments. Apply only missing reviewed migrations in filename order. The ledger was reconciled on December 5, 2026; see the [catch-up plan](supabase-migration-catch-up-plan.md). This feature uses the existing
[20261205162601_school_live_streams.sql](../supabase/migrations/20261205162601_school_live_streams.sql), after
[20261205162552_tournament_pages.sql](../supabase/migrations/20261205162552_tournament_pages.sql), which itself
follows [20261205162544_division_pages.sql](../supabase/migrations/20261205162544_division_pages.sql).
The link policies also depend on `can_manage_social`, defined by
[20261115150220_school_social_accounts.sql](../supabase/migrations/20261115150220_school_social_accounts.sql),
and the earlier school/staff schema. No new or modified migration is required for this form fix. Do not rerun
already-applied migrations. Use a separate local/test environment first; ShoreConfNJSite (`jrtcyihpdrcnhxgproyw`)
is production, not test or staging, and changes there require Greg's explicit authorization. See the separate
[baseline history-repair record](migration-history-repair.md) for its separate authorization and execution status.


**Verification limits:** no Supabase project was contacted, no migration was applied, and no tests were added or
run for this fix, as requested. JavaScript syntax and Git whitespace/diff checks are recorded in the delivery
summary; those checks do not prove authenticated saves or cross-school write denials. Owner follow-up, when
authorized: confirm add/update/remove and public visibility, reject another school's AD writes, and confirm
uninvited/removed staff and anonymous visitors cannot write. Rehearse at phone and desktop widths.

Greg confirmed that Alexa now has Developer access to Supabase; the dashboard invitation step is complete
(owner-reported, not independently checked). Her website staff invitation is separate: confirm it uses her
sign-in email and intended role if she needs the staff workspace. No invitation was sent or changed by the
agent. No environment or network setting changes are needed for these repository edits.


**Read-only Supabase review — December 5, 2026:** the connected shared site project currently has no recorded `school_live_streams` migration. Its migration history ends at `20261202112147_offsite_venues`, while this checkout has the similarly named migration at `20261202112147_offsite_venues.sql`. Reconcile the complete local and remote migration histories before applying the school live-stream migration or any other DDL. No database changes were made during that review.
