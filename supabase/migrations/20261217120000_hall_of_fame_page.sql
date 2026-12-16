-- Information → Shore Conference Athletic Hall of Fame: the conference office edits it in Website updates the same way as
-- About (blocks, a private draft, Publish changes, saved versions). It is a fifth site page, "hall-of-fame", using the
-- existing functions; until it is first published, the public page shows its built-in "Coming soon!".
-- Its content is { "blocks": [ ... ] } like About, so the existing draft and published checks already cover it
-- (any slug other than divisions, sports and quick-chart must hold a blocks list under 100 KB). Only the slug list changes.
-- Rollback: delete from public.site_page_versions where slug = 'hall-of-fame'; delete from public.site_pages where
-- slug = 'hall-of-fame'; then put back the slug check from 20261216120000_quick_chart_page.sql.
alter table public.site_pages drop constraint site_pages_slug_check;
alter table public.site_pages add constraint site_pages_slug_check
  check (slug in ('about', 'divisions', 'sports', 'quick-chart', 'hall-of-fame'));
