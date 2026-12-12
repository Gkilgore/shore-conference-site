-- Gives each sent/private assignment a school team and year without creating or publishing a game.
-- Pending production review. No existing rows are rewritten; sport spellings on existing teams are retained.

create function shore_private.team_sport_name(p_sport text, p_gender text)
returns text language plpgsql immutable set search_path = '' as $$
declare name text := lower(regexp_replace(btrim(p_sport), '\s+', ' ', 'g')); result text;
begin
  if starts_with(name, lower(p_gender) || ' ') then name := substr(name, length(p_gender) + 2); end if;
  if name in ('spring track','winter track','indoor track','outdoor track','track and field','track & field',
    'spring track and field','spring track & field','winter track and field','winter track & field',
    'indoor track and field','indoor track & field','outdoor track and field','outdoor track & field') then name := 'track'; end if;
  if name = 'cheer' then name := 'cheerleading'; end if;
  select sport into result from unnest(array[
    'Baseball','Basketball','Bowling','Cheerleading','Cross Country','Fencing','Field Hockey',
    'Flag Football','Football','Golf','Gymnastics','Ice Hockey','Lacrosse','Soccer','Softball',
    'Swimming','Tennis','Track','Volleyball','Wrestling'
  ]) sport where lower(sport) = name;
  return result;
end;
$$;
revoke all on function shore_private.team_sport_name(text,text) from public,anon,authenticated;

-- This runs inside the existing checked send/private-save transaction. A failed send rolls teams back too.
create function shore_private.assignment_school_team()
returns trigger language plpgsql security definer set search_path = '' as $$
declare doc jsonb := new.document; sport_name text; school_team public.teams; matches integer; year integer;
begin
  if (tg_op='INSERT' and not shore_private.builder_access(null,true))
    or (tg_op='UPDATE' and not shore_private.builder_access(new.school_id,false)) then
    raise exception 'This account cannot assign that school team.' using errcode='42501';
  end if;
  sport_name := shore_private.team_sport_name(doc->>'sport',doc->>'gender');
  if sport_name is null or coalesce(doc->>'gender','') not in ('Girls','Boys','Coed')
    or coalesce(doc->>'level','') not in ('Varsity','JV','Freshman')
    or coalesce(doc->>'season','') not in ('Fall','Winter','Spring') then
    raise exception 'Choose a sport from the conference list, gender, level and season.' using errcode='22023';
  end if;
  year := shore_private.schedule_year((doc->>'game_date')::date,doc->>'season');
  -- Serialize builder/private-save resolution of the same identity; exact-name uniqueness also protects AD inserts.
  perform pg_advisory_xact_lock(hashtextextended(concat_ws('|',new.school_id,sport_name,doc->>'gender',doc->>'level',doc->>'season'),0));
  select count(*) into matches from public.teams t where t.school_id=new.school_id
    and shore_private.team_sport_name(t.sport,t.gender)=sport_name
    and t.gender=doc->>'gender' and t.level=doc->>'level' and t.season=doc->>'season';
  if matches>1 then
    raise exception 'More than one saved team matches this sport, gender, level and season. Review the school teams before sending.' using errcode='22023';
  end if;
  if matches=0 then
    insert into public.teams(school_id,sport,gender,level,season)
    values(new.school_id,sport_name,doc->>'gender',doc->>'level',doc->>'season') on conflict do nothing;
  end if;
  select * into strict school_team from public.teams t where t.school_id=new.school_id
    and shore_private.team_sport_name(t.sport,t.gender)=sport_name
    and t.gender=doc->>'gender' and t.level=doc->>'level' and t.season=doc->>'season';
  insert into public.team_seasons(school_id,team_id,season_year)
    values(new.school_id,school_team.id,year) on conflict do nothing;
  -- Use the team's saved spelling so the normal game saver reuses its exact identity when the AD posts.
  new.document := doc || jsonb_build_object('school_id',new.school_id,'sport',school_team.sport,
    'team_id',school_team.id,'season_year',year);
  return new;
end;
$$;
revoke all on function shore_private.assignment_school_team() from public,anon,authenticated;
create trigger schedule_assignment_team before insert or update of document on public.schedule_assignments
  for each row execute function shore_private.assignment_school_team();

-- Pending assignments keep a team/year in use even though they are deliberately absent from games.
create function shore_private.builder_team_in_use(p_team uuid,p_year integer default null)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.teams t join public.schedule_assignments a on a.school_id=t.school_id
    where t.id=p_team and a.posted_at is null
      and shore_private.team_sport_name(a.document->>'sport',a.document->>'gender')=shore_private.team_sport_name(t.sport,t.gender)
      and a.document->>'gender'=t.gender and a.document->>'level'=t.level and a.document->>'season'=t.season
      and (p_year is null or shore_private.schedule_year((a.document->>'game_date')::date,t.season)=p_year));
$$;
revoke all on function shore_private.builder_team_in_use(uuid,integer) from public,anon,authenticated;

create or replace function shore_private.team_season_in_use(p_team uuid,p_year integer)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.games g join public.teams t on t.id=g.team_id
      where g.team_id=p_team and shore_private.schedule_year(g.game_date,t.season)=p_year)
    or exists(select 1 from public.team_publications p where p.team_id=p_team and p.season_year=p_year)
    or shore_private.builder_team_in_use(p_team,p_year);
$$;

create function shore_private.keep_assigned_team()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if shore_private.builder_team_in_use(old.id) then
    raise exception 'This team has conference assignments that are not posted.' using errcode='23503';
  end if;
  return old;
end;
$$;
revoke all on function shore_private.keep_assigned_team() from public,anon,authenticated;
create trigger keep_conference_assigned_team before delete on public.teams
  for each row execute function shore_private.keep_assigned_team();

-- Preserve send validation and receipts; compare legacy sport names through the same identity resolver.
create or replace function shore_private.send_schedule_build(p_id uuid,p_revision integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  master public.schedule_builds;
  setup jsonb; matches jsonb; roster text[]; days text[];
  school_count integer; meetings integer; season_year integer;
begin
  if not shore_private.builder_access(null,true) then
    raise exception 'Only the conference office can send a master schedule.' using errcode='42501';
  end if;
  select * into master from public.schedule_builds where id=p_id for update;
  if master.id is null or master.revision <> p_revision then
    raise exception 'The master changed. Reopen it before sending.' using errcode='40001';
  end if;
  -- A retried send after a lost response returns the same receipt, never another assignment.
  if master.state='sent' then return to_jsonb(master); end if;
  setup := master.document->'setup'; matches := master.document->'games';
  if jsonb_typeof(setup->'roster') is distinct from 'array'
    or jsonb_typeof(setup->'dates') is distinct from 'array' then
    raise exception 'Choose schools and playing dates.' using errcode='22023';
  end if;
  select array_agg(x) into roster from jsonb_array_elements_text(setup->'roster') x;
  select array_agg(x) into days from jsonb_array_elements_text(setup->'dates') x;
  school_count := coalesce(cardinality(roster),0);
  meetings := (setup->>'meetings')::integer; season_year := (setup->>'year')::integer;
  if school_count not between 2 and 48 or coalesce(cardinality(days),0) not between 1 and 180
    or meetings is null or meetings not in (1,2) or season_year is null or season_year not between 2000 and 2100
    or coalesce(length(btrim(setup->>'division')),0) not between 1 and 80
    or coalesce(length(btrim(setup->>'sport')),0) not between 1 and 60
    or coalesce(setup->>'gender','') not in ('Girls','Boys','Coed')
    or coalesce(setup->>'level','') not in ('Varsity','JV','Freshman')
    or coalesce(setup->>'season','') not in ('Fall','Winter','Spring')
    or (select count(distinct x) from unnest(roster) x) <> school_count
    or (select count(distinct x) from unnest(days) x) <> cardinality(days)
    or exists(select 1 from unnest(roster) x where not exists(select 1 from public.schools s where s.slug=x and s.is_conference_member)) then
    raise exception 'Complete the team, division, schools and playing dates.' using errcode='22023';
  end if;
  if exists(select 1 from unnest(days) d where d !~ '^\d{4}-\d{2}-\d{2}$' or d::date::text <> d
    or extract(year from d::date)::integer <> season_year +
      case when setup->>'season'='Winter' and extract(month from d::date)<7 then 1 else 0 end) then
    raise exception 'Check the playing dates and schedule year.' using errcode='22023';
  end if;
  if jsonb_array_length(matches) <> school_count*(school_count-1)/2*meetings
    or exists(select 1 from jsonb_to_recordset(matches) as g(id integer,date text,home text,away text)
      where g.id is null or g.id<1 or coalesce(g.date,'')<>all(days)
        or g.home is null or g.away is null or g.home<>all(roster) or g.away<>all(roster) or g.home=g.away)
    or (select count(distinct g.id) from jsonb_to_recordset(matches) as g(id integer)) <> jsonb_array_length(matches) then
    raise exception 'Check matchup identities, dates and participating schools.' using errcode='22023';
  end if;
  if exists(with g as (select * from jsonb_to_recordset(matches) as x(date text,home text,away text)),
    appearances as (select date,home school from g union all select date,away from g)
    select 1 from appearances group by date,school having count(*)>1)
    or exists(with g as (select * from jsonb_to_recordset(matches) as x(home text,away text))
      select 1 from unnest(roster) a cross join unnest(roster) b where a<b and
        ((select count(*) from g where least(home,away)=a and greatest(home,away)=b)<>meetings
         or (meetings=2 and (select count(distinct home) from g where least(home,away)=a and greatest(home,away)=b)<>2)))
    or exists(with g as (select * from jsonb_to_recordset(matches) as x(home text,away text))
      select 1 from unnest(roster) s where abs((select count(*) from g where home=s)-(select count(*) from g where away=s))>1) then
    raise exception 'Resolve overlapping dates, opponent counts and home/away balance.' using errcode='22023';
  end if;
  if exists(select 1 from public.games g join public.teams t on t.id=g.team_id
    join jsonb_to_recordset(matches) as m(date date,home text,away text)
      on g.school_id in (m.home,m.away) and g.game_date=m.date
    where g.status<>'Canceled' and shore_private.team_sport_name(t.sport,t.gender)=shore_private.team_sport_name(setup->>'sport',setup->>'gender')
      and t.gender=setup->>'gender' and t.level=setup->>'level') then
    raise exception 'A participating team already has a school game on a selected matchup date. Resolve that conflict before sending.' using errcode='22023';
  end if;
  if exists(select 1 from public.schedule_builds b
    cross join lateral jsonb_to_recordset(b.document->'games') as old(date text,home text,away text)
    join jsonb_to_recordset(matches) as new(date text,home text,away text)
      on old.date=new.date and (old.home in (new.home,new.away) or old.away in (new.home,new.away))
    where b.state='sent' and shore_private.team_sport_name(b.document->'setup'->>'sport',b.document->'setup'->>'gender')=shore_private.team_sport_name(setup->>'sport',setup->>'gender')
      and b.document->'setup'->>'gender'=setup->>'gender' and b.document->'setup'->>'level'=setup->>'level') then
    raise exception 'A participating team already has sent assignments on a matchup date. Reopen the sent master instead of sending a duplicate.' using errcode='22023';
  end if;
  insert into public.schedule_assignments(build_id,match_id,school_id,document)
  select master.id,g.id,s.school,jsonb_build_object(
    'school_id',s.school,'sport',setup->>'sport','gender',setup->>'gender','level',setup->>'level','season',setup->>'season',
    'game_date',g.date,'home_away',case when s.school=g.home then 'Home' else 'Away' end,
    'opponent_school_id',case when s.school=g.home then g.away else g.home end,
    'opponent_name',null,'display_opponent',opponent.name,'status','Scheduled','game_type','Game','location','',
    'start_time',null)
  from jsonb_to_recordset(matches) as g(id integer,date text,home text,away text)
    cross join lateral (values(g.home),(g.away)) s(school)
    join public.schools opponent on opponent.slug=case when s.school=g.home then g.away else g.home end;
  update public.schedule_builds set state='sent',sent_at=now(),updated_at=now() where id=master.id returning * into master;
  return to_jsonb(master);
end;
$$;


-- The normal saver keeps its permission, game, posting and transportation behavior. Only team resolution changes.
-- The invoker may compare sport strings; this helper reads no tables or staff data.
grant execute on function shore_private.team_sport_name(text,text) to authenticated;

create or replace function public.save_staff_game(input jsonb)
returns uuid language plpgsql set search_path = '' as $$
declare
  school text := input ->> 'school_id';
  target_game uuid := (input ->> 'id')::uuid;
  saved_game uuid;
  selected_team uuid;
  candidates uuid[];
  game public.games;
begin
  if not shore_private.can_manage_schedule(school) then
    raise exception 'This account cannot edit that school.' using errcode = '42501';
  end if;
  perform set_config('shore.import_batch', coalesce(input ->> 'import_batch', ''), true);

  -- Exact saved spelling first; otherwise reuse one unambiguous controlled sport identity.
  select id into selected_team from public.teams t
  where t.school_id=school and t.sport=btrim(input->>'sport')
    and t.gender=input->>'gender' and t.level=input->>'level' and t.season=input->>'season';
  if selected_team is null then
    select array_agg(t.id) into candidates from public.teams t
    where t.school_id=school
      and shore_private.team_sport_name(t.sport,t.gender)=shore_private.team_sport_name(input->>'sport',input->>'gender')
      and t.gender=input->>'gender' and t.level=input->>'level' and t.season=input->>'season';
    if cardinality(candidates)>1 then
      raise exception 'More than one saved team matches. Review the school teams before saving.' using errcode='22023';
    end if;
    selected_team := candidates[1];
  end if;
  if selected_team is null then
    insert into public.teams (school_id, sport, gender, level, season)
    values (school, btrim(input ->> 'sport'), input ->> 'gender', input ->> 'level', input ->> 'season')
    on conflict (school_id, sport, gender, level, season) do nothing
    returning id into selected_team;

    if selected_team is null then
      select id into selected_team from public.teams
      where school_id = school and sport = btrim(input ->> 'sport')
        and gender = input ->> 'gender' and level = input ->> 'level' and season = input ->> 'season';
    end if;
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
