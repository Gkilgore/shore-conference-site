-- Which years each team runs. A team (school, sport, gender, level, season) is still one record across years, so
-- games, posted schedules and history keep lining up. A team runs in a year when it has a row here for that year's
-- season_year (the year its schedule is filed under: Fall and Winter by the year they start, Spring by the year it
-- is played, the same as shore_private.schedule_year). An AD can take a team out of one year without touching
-- other years, for example no Freshman soccer next fall.

create table public.team_seasons (
  school_id text not null,
  team_id uuid not null,
  season_year integer not null check (season_year between 2000 and 2200),
  added_at timestamptz not null default statement_timestamp(),
  primary key (team_id, season_year),
  foreign key (school_id, team_id) references public.teams(school_id, id) on delete cascade
);
create index team_seasons_school_idx on public.team_seasons(school_id, season_year);

alter table public.team_seasons enable row level security;
revoke all on public.team_seasons from public, anon, authenticated;
grant select, insert, delete on public.team_seasons to authenticated;

create policy team_seasons_read on public.team_seasons for select to authenticated
  using (shore_private.can_manage_schedule(school_id, true));
create policy team_seasons_add on public.team_seasons for insert to authenticated
  with check (shore_private.can_manage_schedule(school_id));
-- A team leaves a year only when it has no games and no posted schedule in that year. The check reads games and
-- posted schedules directly, whatever the caller can read.
create function shore_private.team_season_in_use(p_team uuid, p_year integer)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
      select 1 from public.games g join public.teams t on t.id = g.team_id
      where g.team_id = p_team and shore_private.schedule_year(g.game_date, t.season) = p_year)
    or exists (select 1 from public.team_publications p where p.team_id = p_team and p.season_year = p_year);
$$;
revoke all on function shore_private.team_season_in_use(uuid, integer) from public, anon, authenticated;
grant execute on function shore_private.team_season_in_use(uuid, integer) to authenticated;
create policy team_seasons_remove on public.team_seasons for delete to authenticated
  using (shore_private.can_manage_schedule(school_id)
    and not shore_private.team_season_in_use(team_id, season_year));

-- A game always puts its team on that year's list, however it was saved (editor, import, copy).
create function shore_private.team_season_from_game()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.team_seasons(school_id, team_id, season_year)
  select new.school_id, new.team_id, shore_private.schedule_year(new.game_date, t.season)
  from public.teams t where t.id = new.team_id
  on conflict do nothing;
  return new;
end;
$$;
revoke all on function shore_private.team_season_from_game() from public, anon, authenticated;
create trigger games_team_season after insert or update of team_id, game_date on public.games
  for each row execute function shore_private.team_season_from_game();

-- Seasons that have been started for a school. Starting copies last year's teams once; after that the season's
-- list is the AD's own (a removed team stays removed, even if every team is removed).
create table public.team_season_starts (
  school_id text not null references public.schools(slug),
  season text not null check (season in ('Fall', 'Winter', 'Spring')),
  season_year integer not null check (season_year between 2000 and 2200),
  started_at timestamptz not null default statement_timestamp(),
  primary key (school_id, season, season_year)
);
alter table public.team_season_starts enable row level security;
revoke all on public.team_season_starts from public, anon, authenticated;
grant select, insert on public.team_season_starts to authenticated;
create policy team_season_starts_read on public.team_season_starts for select to authenticated
  using (shore_private.can_manage_schedule(school_id, true));
create policy team_season_starts_add on public.team_season_starts for insert to authenticated
  with check (shore_private.can_manage_schedule(school_id));

-- Starting a season copies last year's teams of that season, the first time only. It runs with the caller's own
-- permissions (shore_private.can_manage_schedule reads only the caller's staff record). A game already saved in the new
-- year (which put its own team on the list) does not count as starting it. The AD then removes any team that is
-- not running. Returns how many teams were copied (0 once started).
create function public.start_team_season(p_school text, p_season text, p_year integer)
returns integer language plpgsql set search_path = '' as $$
declare copied integer;
begin
  if not shore_private.can_manage_schedule(p_school) then
    raise exception 'This account cannot change that school''s teams.' using errcode = '42501';
  end if;
  if p_season not in ('Fall', 'Winter', 'Spring') or p_year not between 2000 and 2200 then
    raise exception 'Choose Fall, Winter or Spring and a school year.' using errcode = '22023';
  end if;
  insert into public.team_season_starts(school_id, season, season_year) values (p_school, p_season, p_year)
  on conflict do nothing;
  if not found then return 0; end if;
  insert into public.team_seasons(school_id, team_id, season_year)
  select s.school_id, s.team_id, p_year
  from public.team_seasons s join public.teams t on t.id = s.team_id
  where s.school_id = p_school and t.season = p_season and s.season_year = p_year - 1
  on conflict do nothing;
  get diagnostics copied = row_count;
  return copied;
end;
$$;
revoke all on function public.start_team_season(text, text, integer) from public, anon;
grant execute on function public.start_team_season(text, text, integer) to authenticated;

-- Existing teams: every year they have games or a posted schedule, plus this school year (2026–27), so the
-- lists look the same as before on the day this runs.
insert into public.team_seasons(school_id, team_id, season_year)
select distinct g.school_id, g.team_id, shore_private.schedule_year(g.game_date, t.season)
from public.games g join public.teams t on t.id = g.team_id
on conflict do nothing;
insert into public.team_seasons(school_id, team_id, season_year)
select p.school_id, p.team_id, p.season_year from public.team_publications p
on conflict do nothing;
insert into public.team_seasons(school_id, team_id, season_year)
select t.school_id, t.id, case when t.season = 'Spring' then 2027 else 2026 end from public.teams t
on conflict do nothing;
-- Every season up to this one that already has teams counts as started; later years start when first opened.
insert into public.team_season_starts(school_id, season, season_year)
select distinct s.school_id, t.season, s.season_year
from public.team_seasons s join public.teams t on t.id = s.team_id
where s.season_year <= case when t.season = 'Spring' then 2027 else 2026 end
on conflict do nothing;
