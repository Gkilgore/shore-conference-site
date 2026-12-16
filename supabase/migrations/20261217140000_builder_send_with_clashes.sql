-- Schedule Builder: a master sends even when a school already has its own game for that team on a matchup date.
-- Before, send_schedule_build refused the whole master ("A participating team already has a school game on a
-- selected matchup date"), which stopped the office over one school's calendar. Now the master sends; the school's
-- AD sees each clashing assignment flagged in My Teams (js/staff-assignment-bulk.js) and fixes it there. Posting an
-- assignment still refuses a second game for the team that day, so no calendar gets both games.
-- Everything else in the send is unchanged, including refusing a duplicate of an already-sent master.
-- Rollback: re-run shore_private.send_schedule_build from 20261215104718_conference_scheduling_access.sql.
create or replace function shore_private.send_schedule_build(p_id uuid,p_revision integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  master public.schedule_builds;
  setup jsonb; matches jsonb; roster text[]; days text[]; blackout_days text[] := '{}';
  school_count integer; meetings integer; season_year integer; max_streak integer; team_genders text[];
begin
  if not shore_private.builder_access(null,true) and public.my_conference_scheduling() is null then
    raise exception 'Only the conference office can send a master schedule.' using errcode='42501';
  end if;
  select * into master from public.schedule_builds where id=p_id for update;
  if not shore_private.builder_access(null,true) and master.created_by_email is distinct from public.my_conference_scheduling() then
    raise exception 'This account cannot send that schedule.' using errcode='42501';
  end if;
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
    or meetings is null or meetings not between 1 and 180 or season_year is null or season_year not between 2000 and 2100
    or coalesce(length(btrim(setup->>'division')),0) not between 1 and 80
    or coalesce(length(btrim(setup->>'sport')),0) not between 1 and 60
    or coalesce(setup->>'gender','') not in ('Girls','Boys','Coed','Boys and Girls')
    or coalesce(setup->>'level','') not in ('Varsity','JV','Freshman')
    or coalesce(setup->>'season','') not in ('Fall','Winter','Spring')
    or (select count(distinct x) from unnest(roster) x) <> school_count
    or (select count(distinct x) from unnest(days) x) <> cardinality(days)
    or exists(select 1 from unnest(roster) x where not exists(select 1 from public.schools s where s.slug=x and s.is_conference_member)) then
    raise exception 'Complete the team, division, schools and playing dates.' using errcode='22023';
  end if;
  -- A Boys and Girls master assigns each school's boys' and girls' teams; any other master assigns one team.
  team_genders := case when setup->>'gender'='Boys and Girls' then array['Boys','Girls'] else array[setup->>'gender'] end;
  -- The builder's own limit; it also bounds the work below.
  if school_count*(school_count-1)/2*meetings > 3000 then
    raise exception 'This draw exceeds the 3,000-game limit. Reduce the roster or games per opponent.' using errcode='22023';
  end if;
  -- Blackouts and the streak limit came with the builder's planning tools; a master without them has none.
  if jsonb_typeof(setup->'blackouts')='array' then
    if exists(select 1 from jsonb_array_elements(setup->'blackouts') b
        where jsonb_typeof(b) is distinct from 'object' or coalesce(b->>'date','') !~ '^\d{4}-\d{2}-\d{2}$') then
      raise exception 'Check the blackout dates.' using errcode='22023';
    end if;
    select coalesce(array_agg(b->>'date'),'{}') into blackout_days from jsonb_array_elements(setup->'blackouts') b;
  elsif coalesce(jsonb_typeof(setup->'blackouts'),'null')<>'null' then
    raise exception 'Check the blackout dates.' using errcode='22023';
  end if;
  max_streak := case when jsonb_typeof(setup->'maxStreak')='number' and (setup->>'maxStreak') ~ '^\d{1,3}$'
    then (setup->>'maxStreak')::integer end;
  if (max_streak is null and coalesce(jsonb_typeof(setup->'maxStreak'),'null')<>'null') or max_streak>180 then
    raise exception 'Check the home/away streak limit.' using errcode='22023';
  end if;
  max_streak := coalesce(max_streak,0);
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
  if exists(select 1 from jsonb_to_recordset(matches) as g(date text) where g.date=any(blackout_days)) then
    raise exception 'A matchup falls on a blackout date. Move it before sending.' using errcode='22023';
  end if;
  if exists(with g as (select * from jsonb_to_recordset(matches) as x(date text,home text,away text)),
    appearances as (select date,home school from g union all select date,away from g)
    select 1 from appearances group by date,school having count(*)>1)
    or exists(with g as (select * from jsonb_to_recordset(matches) as x(home text,away text))
      select 1 from unnest(roster) a cross join unnest(roster) b where a<b and
        ((select count(*) from g where least(home,away)=a and greatest(home,away)=b)<>meetings
         -- Each pair's hosts split as evenly as its meetings allow: 1-1, 2-1, 2-2 and so on.
         or abs(2*(select count(*) from g where home=a and away=b)-meetings)>1))
    or exists(with g as (select * from jsonb_to_recordset(matches) as x(home text,away text))
      select 1 from unnest(roster) s where abs((select count(*) from g where home=s)-(select count(*) from g where away=s))>1) then
    raise exception 'Resolve overlapping dates, opponent counts and home/away balance.' using errcode='22023';
  end if;
  -- Each school's runs of home or away games in date order, counted the way the builder counts them.
  if max_streak>0 and exists(with g as (select * from jsonb_to_recordset(matches) as x(date text,home text,away text)),
    sides as (select home school,date,'home' side from g union all select away,date,'away' from g),
    runs as (select school,side,row_number() over(partition by school order by date)
      - row_number() over(partition by school,side order by date) streak_group from sides)
    select 1 from runs group by school,side,streak_group having count(*)>max_streak) then
    raise exception 'A school has more consecutive home or away games than the streak limit allows.' using errcode='22023';
  end if;
  -- A school's own game for this team on a matchup date no longer stops the send (Alexa, December 16): the office
  -- sends the master, and that school's AD sees the clash flagged on the assignment in My Teams. Posting still
  -- refuses a second game for the team that day (save_schedule_assignment), so a calendar never gets both.
  if exists(select 1 from public.schedule_builds b
    cross join lateral jsonb_to_recordset(b.document->'games') as old(date text,home text,away text)
    join jsonb_to_recordset(matches) as new(date text,home text,away text)
      on old.date=new.date and (old.home in (new.home,new.away) or old.away in (new.home,new.away))
    where b.state='sent' and shore_private.team_sport_name(b.document->'setup'->>'sport',b.document->'setup'->>'gender')=shore_private.team_sport_name(setup->>'sport',setup->>'gender')
      and (case when b.document->'setup'->>'gender'='Boys and Girls' then array['Boys','Girls']
        else array[b.document->'setup'->>'gender'] end) && team_genders
      and b.document->'setup'->>'level'=setup->>'level') then
    raise exception 'A participating team already has sent assignments on a matchup date. Reopen the sent master instead of sending a duplicate.' using errcode='22023';
  end if;
  insert into public.schedule_assignments(build_id,match_id,school_id,team_gender,document)
  select master.id,g.id,s.school,tg.gender,jsonb_build_object(
    'school_id',s.school,'sport',setup->>'sport','gender',tg.gender,'level',setup->>'level','season',setup->>'season',
    'game_date',g.date,'home_away',case when s.school=g.home then 'Home' else 'Away' end,
    'opponent_school_id',case when s.school=g.home then g.away else g.home end,
    'opponent_name',null,'display_opponent',opponent.name,'status','Scheduled','game_type','Game','location','',
    'start_time',null)
  from jsonb_to_recordset(matches) as g(id integer,date text,home text,away text)
    cross join lateral (values(g.home),(g.away)) s(school)
    cross join unnest(team_genders) tg(gender)
    join public.schools opponent on opponent.slug=case when s.school=g.home then g.away else g.home end;
  update public.schedule_builds set state='sent',sent_at=now(),updated_at=now() where id=master.id returning * into master;
  return to_jsonb(master);
end;
$$;
