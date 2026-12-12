-- Sports whose boys' and girls' calendar entries show once as "Boys & Girls" when everything but gender, notes and bus
-- matches (Greg, December 12). It starts with the meet sports; the conference office and site admins change it in the
-- staff Schedule Builder tab, and the public calendar function reads it. Without this table the function uses the
-- same starting list.
create table public.calendar_combined_sports (
  sport text primary key check (shore_private.team_sport_name(sport, null) is not distinct from sport),
  updated_at timestamptz not null default now(),
  updated_by text default shore_private.verified_staff_email()
);
alter table public.calendar_combined_sports enable row level security;
revoke all on public.calendar_combined_sports from anon, authenticated;
grant select on public.calendar_combined_sports to anon, authenticated, service_role;
grant insert, delete on public.calendar_combined_sports to authenticated;
create policy combined_sports_read on public.calendar_combined_sports for select to anon, authenticated using (true);
create policy combined_sports_add on public.calendar_combined_sports for insert to authenticated
  with check (shore_private.builder_access(null, true));
create policy combined_sports_remove on public.calendar_combined_sports for delete to authenticated
  using (shore_private.builder_access(null, true));
insert into public.calendar_combined_sports(sport)
values ('Swimming'), ('Track'), ('Cross Country'), ('Bowling'), ('Fencing'), ('Wrestling');
