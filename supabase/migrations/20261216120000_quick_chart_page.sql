-- AD Resources → Quick Chart: the conference office and site admins edit the tournament Quick Chart in place.
-- It is a fourth site page, "quick-chart", using the existing draft, publish and saved-version functions
-- (Save changes saves the draft and publishes it at once). Its content is
-- { "seasons": [{ "season": "Fall", "years": [{ "schoolYear": 2026, "label": "2026–27", "sports": [ ... ] }] }],
--   "updatedAt": "<when it was saved>" }.
-- Until it is first published, the dashboard shows the chart built into data/quick-chart.js.
-- Anyone can read the published chart through read_site_page, as with the other pages; only can_manage_documents
-- (conference office and site admins) can change it. No new functions.
-- Rollback: delete from public.site_page_versions where slug = 'quick-chart'; delete from public.site_pages where
-- slug = 'quick-chart'; then re-run the three constraints from 20261205162552_tournament_pages.sql.
alter table public.site_pages drop constraint site_pages_slug_check;
alter table public.site_pages add constraint site_pages_slug_check
  check (slug in ('about', 'divisions', 'sports', 'quick-chart'));

-- The chart holds a seasons list, up to 300 KB so many school years fit.
alter table public.site_pages drop constraint site_pages_draft_check;
alter table public.site_pages add constraint site_pages_draft_check check (draft is null or (
  coalesce(case slug
    when 'divisions' then jsonb_typeof(draft->'lists') = 'array'
    when 'sports' then jsonb_typeof(draft->'sports') = 'object'
    when 'quick-chart' then jsonb_typeof(draft->'seasons') = 'array'
    else jsonb_typeof(draft->'blocks') = 'array' end, false)
  and octet_length(draft::text) <= case slug when 'sports' then 600000 when 'quick-chart' then 300000 else 100000 end));
alter table public.site_pages drop constraint site_pages_published_check;
alter table public.site_pages add constraint site_pages_published_check check (published is null or (
  coalesce(case slug
    when 'divisions' then jsonb_typeof(published->'lists') = 'array'
    when 'sports' then jsonb_typeof(published->'sports') = 'object'
    when 'quick-chart' then jsonb_typeof(published->'seasons') = 'array'
    else jsonb_typeof(published->'blocks') = 'array' end, false)
  and octet_length(published::text) <= case slug when 'sports' then 600000 when 'quick-chart' then 300000 else 100000 end));
