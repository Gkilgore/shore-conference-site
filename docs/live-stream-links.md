# School live stream links

Added December 5, 2026. Each school can save one link to the page where it streams its games, such as its NFHS
Network or YouTube page. Only the link is saved; video stays on the streaming site.

## What visitors see

A **Live stream** button on the school's calendar page (`school.html`), in the top box next to Subscribe and
Athletics site. It opens the stream page in a new tab. The button shows all the time, not only on game days, and is
hidden when the school has not saved a link.

## Where staff add it

**School settings → Live Stream Link.** Paste the address and choose Save link. Open checks it in a new tab;
Remove takes the button off the school page. A saved change shows on the public page straight away, with no draft
step.

- The school's AD manages its own link. Conference admins and site admins can manage it for every school (the same
  access as Social media, `shore_private.can_manage_social`).
- `js/live-stream-links.js` checks the link: a web address is required, `www.…` is saved as `https://www.…`,
  `http://` becomes `https://`, and anything else (sign-in details, other kinds of links, 300+ characters) is refused
  with a sentence saying what to fix. The school page checks the saved link again before showing the button.

## Database

`school_live_streams`: one row per school (`school_id`, `url`, `updated_at`). Anyone can read it; only staff with
access can add, change or remove it. Added by `supabase/migrations/20261213000100_school_live_streams.sql`, which
Greg applies to the test project and then the live project. Until then, the tab says the migration is needed and
the school page shows no button.
