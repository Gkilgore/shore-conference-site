-- Division lists join Website updates: conference admins and site admins edit them as a second site page,
-- "divisions", with the same private draft, Publish changes and saved versions as About.
-- Its content is { "lists": [ ... ] }: only lists the office has changed, keyed by sport, team, season and year.
-- Lists nobody has changed keep showing the conference's official lists from data/conference-resources.js.
-- Read-only for everyone else, through read_site_page. No new functions: the existing ones take the slug.
-- Apply after 20261210000100_website_pages.sql, to the test project first; never to the live project without Greg.
alter table public.site_pages drop constraint site_pages_slug_check;
alter table public.site_pages add constraint site_pages_slug_check check (slug in ('about', 'divisions'));

-- About holds blocks; divisions holds lists. Each stays under 100 KB.
alter table public.site_pages drop constraint site_pages_draft_check;
alter table public.site_pages add constraint site_pages_draft_check check (draft is null or (
  coalesce(case slug when 'divisions' then jsonb_typeof(draft->'lists') = 'array' else jsonb_typeof(draft->'blocks') = 'array' end, false)
  and octet_length(draft::text) <= 100000));
alter table public.site_pages drop constraint site_pages_published_check;
alter table public.site_pages add constraint site_pages_published_check check (published is null or (
  coalesce(case slug when 'divisions' then jsonb_typeof(published->'lists') = 'array' else jsonb_typeof(published->'blocks') = 'array' end, false)
  and octet_length(published::text) <= 100000));
