# Draft migrations (not applied)

These files were never run on production (ShoreConfNJSite) and are kept out of `supabase/migrations/` so `supabase db push` never picks them up. See [the catch-up plan](../../docs/supabase-migration-catch-up-plan.md).

Do not run any of them as written. `coach_emails` carries an old copy of `save_staff_game` that would undo later changes, and `transportation_contacts_multiple` replaces a live table. To revive one: rewrite it against the current live functions, rehearse it on the development project, give it a new timestamp with `supabase migration new`, and move it back with Greg's approval.
