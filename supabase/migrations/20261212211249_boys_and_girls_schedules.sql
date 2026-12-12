-- Boys and Girls schedules (Greg, December 12). One Schedule Builder master can cover a sport's boys' and girls'
-- teams: sending it gives each school a private Boys assignment and a Girls assignment for every matchup, and
-- finishing either one saves and posts both teams' games with the same details. Masters for one team, their
-- assignments and ordinary game saving are unchanged.

-- Each assignment records the team gender it was sent for, so one school and matchup can hold a Boys and a Girls
-- assignment. Existing assignments take the gender they were sent with.
alter table public.schedule_assignments add column team_gender text;
update public.schedule_assignments set team_gender=document->>'gender' where team_gender is null;
alter table public.schedule_assignments alter column team_gender set not null,
  add constraint schedule_assignments_team_gender_check check (team_gender in ('Girls','Boys','Coed')),
  drop constraint schedule_assignments_build_id_match_id_school_id_key,
  add constraint schedule_assignments_build_match_school_team_key unique (build_id,match_id,school_id,team_gender);

-- Same as 20261212202531_builder_send_rules, plus a Boys and Girls master: it checks both teams for existing games
-- and overlapping sent masters, then creates one assignment per team.
create or replace function shore_private.send_schedule_build(p_id uuid,p_revision integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  master public.schedule_builds;
  setup jsonb; matches jsonb; roster text[]; days text[]; blackout_days text[] := '{}';
  school_count integer; meetings integer; season_year integer; max_streak integer; team_genders text[];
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
  if exists(select 1 from public.games g join public.teams t on t.id=g.team_id
    join jsonb_to_recordset(matches) as m(date date,home text,away text)
      on g.school_id in (m.home,m.away) and g.game_date=m.date
    where g.status<>'Canceled' and shore_private.team_sport_name(t.sport,t.gender)=shore_private.team_sport_name(setup->>'sport',setup->>'gender')
      and t.gender=any(team_genders) and t.level=setup->>'level') then
    raise exception 'A participating team already has a school game on a selected matchup date. Resolve that conflict before sending.' using errcode='22023';
  end if;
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

-- Finishing either assignment of a Boys and Girls pair saves (and, when posting, posts) both teams' games with the
-- same details, in one transaction. Each keeps its own team gender. A single-team assignment works as before.
create or replace function shore_private.save_schedule_assignment(p_id uuid,p_revision integer,p_document jsonb,p_post boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare assignment public.schedule_assignments; partner public.schedule_assignments; doc jsonb; partner_doc jsonb;
  saved_game uuid; partner_game uuid; paired boolean; synced boolean;
begin
  select * into assignment from public.schedule_assignments where id=p_id for update;
  if assignment.id is null or not shore_private.builder_access(assignment.school_id,false) then
    raise exception 'This account cannot edit that school assignment.' using errcode='42501';
  end if;
  if assignment.revision<>p_revision or assignment.posted_at is not null then
    raise exception 'This assignment changed or was already posted. Reopen the school schedule.' using errcode='40001';
  end if;
  if p_post is null or jsonb_typeof(p_document) is distinct from 'object' then
    raise exception 'Invalid assignment.' using errcode='22023';
  end if;
  -- The other team's assignment for this school and matchup, when the master covered boys and girls.
  select * into partner from public.schedule_assignments where build_id=assignment.build_id and match_id=assignment.match_id
    and school_id=assignment.school_id and id<>assignment.id for update;
  paired := partner.id is not null;
  synced := paired and partner.posted_at is null;
  -- The owner and a fresh game identity always come from the locked assignment, never the browser.
  doc := (p_document - 'id' - 'revision' - 'team_id' - 'import_batch') || jsonb_build_object('school_id',assignment.school_id);
  -- A paired assignment keeps the team gender it was sent for; only the details are shared.
  if paired then doc := doc || jsonb_build_object('gender',assignment.team_gender); end if;
  if coalesce(doc->>'gender','') not in ('Girls','Boys','Coed')
    or coalesce(doc->>'level','') not in ('Varsity','JV','Freshman')
    or coalesce(doc->>'season','') not in ('Fall','Winter','Spring')
    or coalesce(length(btrim(doc->>'sport')),0) not between 1 and 60
    or coalesce(doc->>'home_away','') not in ('Home','Away')
    or coalesce(doc->>'game_date','') !~ '^\d{4}-\d{2}-\d{2}$'
    or (doc->>'game_date')::date::text <> doc->>'game_date' then
    raise exception 'Check the team, date and home/away.' using errcode='22023';
  end if;
  if synced then
    partner_doc := doc || jsonb_build_object('gender',partner.team_gender,
      'sport',coalesce(shore_private.team_sport_name(doc->>'sport',doc->>'gender'),btrim(doc->>'sport')));
  end if;
  if p_post then
    -- Both teams are checked before either game is saved, so a pair is never half posted.
    if exists(select 1 from public.games g join public.teams t on t.id=g.team_id
      where g.school_id=assignment.school_id and g.game_date=(doc->>'game_date')::date and g.status<>'Canceled'
        and coalesce(shore_private.team_sport_name(t.sport,t.gender),lower(btrim(t.sport)))
          = coalesce(shore_private.team_sport_name(doc->>'sport',doc->>'gender'),lower(btrim(doc->>'sport')))
        and t.level=doc->>'level' and (t.gender=doc->>'gender' or (synced and t.gender=partner_doc->>'gender'))) then
      raise exception '%', case when synced then 'The boys'' or girls'' team already has a game on that date. Check the school schedule before posting.'
        else 'This team already has a game on that date. Check the school schedule before posting.' end using errcode='22023';
    end if;
    -- Existing save validates details and posts only this school's game; nothing is saved on receipt or private edits.
    saved_game := public.save_staff_game(doc);
    if synced then partner_game := public.save_staff_game(partner_doc); end if;
  end if;
  update public.schedule_assignments set document=doc,revision=revision+1,game_id=saved_game,
    posted_at=case when p_post then now() else null end where id=assignment.id returning * into assignment;
  if synced then
    update public.schedule_assignments set document=partner_doc,revision=revision+1,game_id=partner_game,
      posted_at=case when p_post then now() else null end where id=partner.id returning * into partner;
  end if;
  if p_post then
    perform shore_private.post_saved_game(saved_game, assignment.school_id);
    if synced then perform shore_private.post_saved_game(partner_game, partner.school_id); end if;
  end if;
  return jsonb_build_object('id',assignment.id,'revision',assignment.revision,'game_id',assignment.game_id)
    || case when synced then jsonb_build_object('partner',jsonb_build_object('id',partner.id,
      'revision',partner.revision,'game_id',partner.game_id)) else '{}'::jsonb end;
end;
$$;
