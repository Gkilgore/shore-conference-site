-- Not yet applied. Greg applies it to the test project, then the live project.
-- School live stream links: one link per school to where its games are streamed (NFHS Network, YouTube, a school
-- streaming page). Only the link is saved; video stays on the streaming site.
-- The link is public (a "Live stream" button on the school's calendar page), so anyone can read it.
-- The same staff who manage a school's social media manage its live stream link: the school's AD, and conference
-- admins and site admins for every school (shore_private.can_manage_social). A saved link shows on the public site
-- straight away; there is no draft step.

create table public.school_live_streams (
  school_id text primary key references public.schools(slug),
  -- A full https:// web address, as written by js/live-stream-links.js: no spaces, no sign-in details, 300
  -- characters or fewer.
  url text not null check (url ~ '^https://[A-Za-z0-9.-]+\.[A-Za-z]{2,}(:[0-9]{2,5})?(/[^[:space:]]*)?$' and length(url) <= 300),
  updated_at timestamptz not null default now()
);

alter table public.school_live_streams enable row level security;
revoke all on public.school_live_streams from public, anon, authenticated;
grant select (school_id, url) on public.school_live_streams to anon, authenticated;
grant insert (school_id, url) on public.school_live_streams to authenticated;
-- Only the link can change. A school's row is never moved to another school.
grant update (url, updated_at) on public.school_live_streams to authenticated;
grant delete on public.school_live_streams to authenticated;

create policy "Anyone reads school live stream links" on public.school_live_streams
  for select to anon, authenticated using (true);
create policy "Staff add school live stream links" on public.school_live_streams
  for insert to authenticated with check (shore_private.can_manage_social(school_id));
create policy "Staff edit school live stream links" on public.school_live_streams
  for update to authenticated
  using (shore_private.can_manage_social(school_id)) with check (shore_private.can_manage_social(school_id));
create policy "Staff remove school live stream links" on public.school_live_streams
  for delete to authenticated using (shore_private.can_manage_social(school_id));
