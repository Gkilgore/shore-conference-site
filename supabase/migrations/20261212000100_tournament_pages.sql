-- Tournaments join Website updates: conference admins and site admins edit each sport's tournaments (this season's
-- dates, site, regulations and bracket, and past champions) as a third site page, "sports", with the same private
-- draft, Publish changes and saved versions as About and Divisions.
-- Its content is { "sports": { "<sport slug>": { "tournaments": [ ... ] } } }: only sports the office has changed.
-- A sport nobody has changed keeps the history built into data/sport-pages.js.
-- Regulations and bracket PDFs are uploaded to conference_documents as before; the page stores their links.
-- Read-only for everyone else, through read_site_page. No new functions: the existing ones take the slug.
-- Apply after 20261211000100_division_pages.sql, to the test project first; never to the live project without Greg.
alter table public.site_pages drop constraint site_pages_slug_check;
alter table public.site_pages add constraint site_pages_slug_check check (slug in ('about', 'divisions', 'sports'));

-- About holds blocks; divisions holds lists; sports holds an object keyed by sport. About and divisions stay under
-- 100 KB; sports, which carries every year of every sport it changes, may use up to 600 KB.
alter table public.site_pages drop constraint site_pages_draft_check;
alter table public.site_pages add constraint site_pages_draft_check check (draft is null or (
  coalesce(case slug
    when 'divisions' then jsonb_typeof(draft->'lists') = 'array'
    when 'sports' then jsonb_typeof(draft->'sports') = 'object'
    else jsonb_typeof(draft->'blocks') = 'array' end, false)
  and octet_length(draft::text) <= case slug when 'sports' then 600000 else 100000 end));
alter table public.site_pages drop constraint site_pages_published_check;
alter table public.site_pages add constraint site_pages_published_check check (published is null or (
  coalesce(case slug
    when 'divisions' then jsonb_typeof(published->'lists') = 'array'
    when 'sports' then jsonb_typeof(published->'sports') = 'object'
    else jsonb_typeof(published->'blocks') = 'array' end, false)
  and octet_length(published::text) <= case slug when 'sports' then 600000 else 100000 end));
