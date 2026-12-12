-- More than one opponent on a game: a tri-meet, a quad wrestling match, a tri-scrimmage. The first opponent stays on
-- public.games as before; the other teams in the event are listed here in order. Every existing game keeps working
-- unchanged. The editor sends them with the save; quick time and bus edits leave them as they are.

create table public.game_opponents (
  game_id uuid not null references public.games(id) on delete cascade,
  position smallint not null check (position between 1 and 7),
  opponent_school_id text references public.schools(slug),
  opponent_directory_slug text references public.opponent_directory(slug) on delete set null,
  opponent_name text check (opponent_name is null or char_length(btrim(opponent_name)) between 1 and 100),
  primary key (game_id, position),
  check (opponent_school_id is not null or opponent_name is not null)
);

alter table public.game_opponents enable row level security;
revoke all on public.game_opponents from public, anon, authenticated;
grant select, insert, delete on public.game_opponents to authenticated;
create policy game_opponents_read on public.game_opponents for select to authenticated
  using (exists (select 1 from public.games g where g.id = game_id and shore_private.can_manage_schedule(g.school_id, true)));
create policy game_opponents_add on public.game_opponents for insert to authenticated
  with check (exists (select 1 from public.games g where g.id = game_id and shore_private.can_manage_schedule(g.school_id)));
create policy game_opponents_remove on public.game_opponents for delete to authenticated
  using (exists (select 1 from public.games g where g.id = game_id and shore_private.can_manage_schedule(g.school_id)));

-- The public copy of a game lists its extra teams, and names the game type only for a scrimmage. Leaving out what a
-- game doesn't have keeps every ordinary game's public copy exactly as it was posted, so nothing shows as changed.
create or replace function shore_private.public_game_payload(g public.games)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('id',g.id,'school_id',g.school_id,'team_id',g.team_id,
    'game_date',g.game_date,'start_time',g.start_time,'home_away',g.home_away,
    'opponent_school_id',g.opponent_school_id,'opponent_directory_slug',g.opponent_directory_slug,
    'opponent_name',g.opponent_name,'location',g.location,'status',g.status,'notes',g.notes,
    'teams',jsonb_build_object('sport',t.sport,'gender',t.gender,'level',t.level,'season',t.season),
    'transportation',jsonb_build_object('bus_departure',tr.bus_departure,'pickup_location',tr.pickup_location,
      'return_time',tr.return_time) ||
      case when tr.early_dismissal_time is null then '{}'::jsonb
        else jsonb_build_object('early_dismissal_time',tr.early_dismissal_time) end)
    -- Only what a game has: a regular game with one opponent keeps the same public copy it always had.
    || case when g.game_type = 'Scrimmage' then jsonb_build_object('game_type','Scrimmage') else '{}'::jsonb end
    || coalesce((select jsonb_build_object('extra_opponents', jsonb_agg(jsonb_build_object(
        'opponent_school_id',o.opponent_school_id,'opponent_directory_slug',o.opponent_directory_slug,
        'opponent_name',o.opponent_name) order by o.position))
      from public.game_opponents o where o.game_id = g.id having count(*) > 0), '{}'::jsonb)
  from public.teams t left join public.transportation tr on tr.game_id=g.id where t.id=g.team_id;
$$;

-- Same as 20261209200341_game_type, plus extra_opponents.
create or replace function public.save_staff_game(input jsonb)
returns uuid language plpgsql set search_path = '' as $$
declare
  school text := input ->> 'school_id';
  target_game uuid := (input ->> 'id')::uuid;
  saved_game uuid;
  selected_team uuid;
  game public.games;
begin
  if not shore_private.can_manage_schedule(school) then
    raise exception 'This account cannot edit that school.' using errcode = '42501';
  end if;
  perform set_config('shore.import_batch', coalesce(input ->> 'import_batch', ''), true);

  insert into public.teams (school_id, sport, gender, level, season)
  values (school, btrim(input ->> 'sport'), input ->> 'gender', input ->> 'level', input ->> 'season')
  on conflict (school_id, sport, gender, level, season) do nothing
  returning id into selected_team;

  if selected_team is null then
    select id into selected_team from public.teams
    where school_id = school and sport = btrim(input ->> 'sport')
      and gender = input ->> 'gender' and level = input ->> 'level' and season = input ->> 'season';
  end if;

  game := jsonb_populate_record(null::public.games, input - 'id' - 'team_id');
  if game.opponent_directory_slug is not null
    and game.opponent_school_id is not null
    and game.opponent_directory_slug <> game.opponent_school_id then
    raise exception 'The selected opponent does not match its directory entry.' using errcode = '22023';
  end if;
  if target_game is null then
    insert into public.games (school_id, team_id, game_date, start_time, opponent_school_id,
      opponent_directory_slug, opponent_name, home_away, location, status, notes, game_type)
    values (school, selected_team, game.game_date, game.start_time, game.opponent_school_id,
      game.opponent_directory_slug, game.opponent_name, game.home_away, btrim(game.location), game.status, game.notes,
      coalesce(game.game_type, 'Game'))
    returning id into saved_game;
  else
    update public.games g set team_id = selected_team, game_date = game.game_date,
      start_time = game.start_time, opponent_school_id = game.opponent_school_id,
      opponent_directory_slug = game.opponent_directory_slug, opponent_name = game.opponent_name,
      home_away = game.home_away, location = btrim(game.location),
      status = game.status, notes = game.notes, game_type = coalesce(game.game_type, g.game_type),
      revision = g.revision + 1
    where g.id = target_game and g.school_id = school and g.revision = game.revision
    returning g.id into saved_game;
    if saved_game is null then
      raise exception 'The game changed or is no longer accessible. Reload the schedule and try again.' using errcode = '40001';
    end if;
  end if;

  -- More teams in the same event (a tri-meet or quad): sent as extra_opponents, in order, after the first
  -- opponent. A save that leaves the key out (a quick time or bus edit) keeps the game's extra teams.
  if input ? 'extra_opponents' then
    if jsonb_typeof(input -> 'extra_opponents') <> 'array' or jsonb_array_length(input -> 'extra_opponents') > 7 then
      raise exception 'Add up to 7 more teams to a game.' using errcode = '22023';
    end if;
    delete from public.game_opponents o where o.game_id = saved_game;
    insert into public.game_opponents (game_id, position, opponent_school_id, opponent_directory_slug, opponent_name)
    select saved_game, x.position, nullif(x.item ->> 'opponent_school_id', ''), nullif(x.item ->> 'opponent_directory_slug', ''),
      nullif(btrim(x.item ->> 'opponent_name'), '')
    from jsonb_array_elements(input -> 'extra_opponents') with ordinality as x(item, position);
    if exists (select 1 from public.game_opponents o where o.game_id = saved_game
        and (o.opponent_school_id = school or o.opponent_directory_slug = school)) then
      raise exception 'A school can''t play itself.' using errcode = '22023';
    end if;
    if exists (select 1 from (
        select coalesce(o.opponent_school_id, o.opponent_directory_slug, lower(o.opponent_name)) as who
        from public.game_opponents o where o.game_id = saved_game
        union all select coalesce(game.opponent_school_id, game.opponent_directory_slug, lower(game.opponent_name))) teams
      group by who having count(*) > 1) then
      raise exception 'Each team can be listed once.' using errcode = '22023';
    end if;
  end if;

  insert into public.transportation
    (game_id, bus_departure, pickup_location, return_time, early_dismissal_time, notes)
  values
    (saved_game, (input ->> 'bus_departure')::time, input ->> 'pickup_location',
      (input ->> 'return_time')::time, (input ->> 'early_dismissal_time')::time,
      input ->> 'transport_notes')
  on conflict (game_id) do update set bus_departure = excluded.bus_departure,
    pickup_location = excluded.pickup_location, return_time = excluded.return_time,
    early_dismissal_time = excluded.early_dismissal_time, notes = excluded.notes;
  perform shore_private.post_saved_game(saved_game, school);
  return saved_game;
end;
$$;
revoke all on function public.save_staff_game(jsonb) from public, anon, authenticated;
grant execute on function public.save_staff_game(jsonb) to authenticated;

-- Same as 20261209200341_game_type, plus: a game matches the other school's entry when that school listed this one
-- as an extra team in the same event.
create or replace function public.game_link_status(school text)
returns table (game_id uuid, linked boolean, reason text)
language sql stable security definer set search_path = '' as $$
  with caller as (
    select 1 from public.users u
    where u.email = shore_private.verified_staff_email()
      and (u.role in ('site_admin', 'conference_office') or (u.role = 'ad' and u.school_id = school))
  ),
  own as (
    select g.id, g.game_date, g.start_time, g.location, g.home_away, g.status, g.game_type,
      coalesce(g.opponent_school_id, g.opponent_directory_slug) as opponent_school_id,
      t.sport, t.gender, t.level, opponent.name as opponent,
      own_school.is_conference_member as own_is_member,
      opponent.is_conference_member as opponent_is_member
    from public.games g
    join public.teams t on t.id = g.team_id
    join public.schools own_school on own_school.slug = g.school_id
    join public.schools opponent on opponent.slug = coalesce(g.opponent_school_id, g.opponent_directory_slug)
    where g.school_id = school and exists (select 1 from caller)
      and exists (select 1 from public.users u where u.role = 'ad' and u.school_id = own_school.slug)
      and exists (select 1 from public.users u where u.role = 'ad' and u.school_id = opponent.slug)
  ),
  candidates as (
    select o.id,
      coalesce(c.start_time = o.start_time, false)::int + (c.location = o.location)::int
        + (c.home_away <> o.home_away)::int as same_fields,
      coalesce(c.start_time = o.start_time, false) as same_time,
      c.location = o.location as same_location,
      c.home_away <> o.home_away as mirrored,
      c.game_type = o.game_type as same_type
    from own o
    join public.games c on c.school_id = o.opponent_school_id
      and (coalesce(c.opponent_school_id, c.opponent_directory_slug) = school
        -- A multi-team event the other school entered with this school as one of its extra teams.
        or exists (select 1 from public.game_opponents x where x.game_id = c.id
          and coalesce(x.opponent_school_id, x.opponent_directory_slug) = school))
      and c.game_date = o.game_date and c.status = 'Scheduled'
      and exists (select 1 from public.users u where u.role = 'ad' and u.school_id = c.school_id)
    join public.teams ct on ct.id = c.team_id
      and ct.sport = o.sport and ct.gender = o.gender and ct.level = o.level
  ),
  best as (
    select distinct on (id) * from candidates order by id, same_fields desc
  )
  select o.id,
    o.status = 'Scheduled' and coalesce(b.same_fields = 3 and b.same_type, false),
    case
      when o.status <> 'Scheduled' then 'This game is ' || lower(o.status)
      when b.id is null then o.opponent || ' has no matching game on this date'
      when b.same_fields = 3 and b.same_type and o.own_is_member and o.opponent_is_member then 'On the conference calendar'
      when b.same_fields = 3 and b.same_type then 'Both schools entered the same game'
      else concat_ws(', ',
        case when not b.same_time then 'Time' end,
        case when not b.same_location then 'Location' end,
        case when not b.mirrored then 'Home/away' end,
        case when not b.same_type then 'Game or scrimmage' end) || ' doesn''t match'
    end
  from own o left join best b on b.id = o.id;
$$;

-- Posted copies saved while the type was always included carry "game_type":"Game". Regular games no longer name it,
-- so those posted copies are brought in line; otherwise each would show as a change that isn't posted. The history
-- trigger compares raw payloads, so it is paused for this one statement: otherwise every cleaned copy would post a
-- "Game updated" notice with nothing changed (caught in the ShoreConfNJ-Test rehearsal, December 11).
alter table public.published_games disable trigger published_game_history;
update public.published_games p set payload = p.payload - 'game_type'
where p.payload ->> 'game_type' = 'Game';
alter table public.published_games enable trigger published_game_history;
