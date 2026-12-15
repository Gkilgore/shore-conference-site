-- Private scheduler assignments. Existing staff permissions and existing accounts are preserved.
create table public.conference_schedulers (
  email text primary key check (email=lower(btrim(email)) and length(email)<=254 and email ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'),
  id uuid not null unique default gen_random_uuid()
);
alter table public.conference_schedulers enable row level security;
revoke all on public.conference_schedulers from public, anon, authenticated;
grant select, delete on public.conference_schedulers to authenticated;
grant insert(email) on public.conference_schedulers to authenticated;
grant select(email) on public.conference_schedulers to supabase_auth_admin;
create policy scheduler_invites on public.conference_schedulers for select to supabase_auth_admin using(true);
create policy scheduler_admin_reads on public.conference_schedulers for select to authenticated
  using ((shore_private.staff_actor()).role='site_admin');
create policy scheduler_admin_adds on public.conference_schedulers for insert to authenticated
  with check ((shore_private.staff_actor()).role='site_admin' and email<>shore_private.verified_staff_email());
create policy scheduler_admin_removes on public.conference_schedulers for delete to authenticated
  using ((shore_private.staff_actor()).role='site_admin' and email<>shore_private.verified_staff_email());

create function shore_private.audit_scheduler_access() returns trigger language plpgsql security definer set search_path='' as $$
begin
  insert into public.staff_access_audit(actor_email,target_email,action,before_access,after_access)
  values(shore_private.verified_staff_email(),coalesce(new.email,old.email),
    case when tg_op='INSERT' then 'added' else 'revoked' end,
    case when tg_op='DELETE' then to_jsonb(old) || '{"role":"scheduler"}'::jsonb end,
    case when tg_op='INSERT' then to_jsonb(new) || '{"role":"scheduler"}'::jsonb end);
  return null;
end;
$$;
revoke all on function shore_private.audit_scheduler_access() from public,anon,authenticated;
create trigger audit_scheduler_access after insert or delete on public.conference_schedulers
  for each row execute function shore_private.audit_scheduler_access();

create function public.my_conference_scheduling() returns text language sql stable security definer set search_path='' as $$
  select email from public.conference_schedulers where email=shore_private.verified_staff_email();
$$;
revoke all on function public.my_conference_scheduling() from public, anon;
grant execute on function public.my_conference_scheduling() to authenticated;

create or replace function public.hook_require_staff_invitation(event jsonb)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select case when exists (
    select 1 from public.users
    where email = lower(btrim(event -> 'user' ->> 'email'))
  ) or exists (select 1 from public.conference_schedulers where email=lower(btrim(event -> 'user' ->> 'email'))) then '{}'::jsonb
  else jsonb_build_object('error', jsonb_build_object(
    'http_code', 403,
    'message', 'Use the email address that was invited.'
  )) end;
$$;

create or replace function shore_private.can_manage_saved_build(p_creator text)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.users u where u.email=shore_private.verified_staff_email()
    and (u.role in ('site_admin','conference_office') or (u.role='ad' and u.email=p_creator))) or coalesce(public.my_conference_scheduling()=p_creator,false);
$$;

create or replace function shore_private.save_schedule_build(p_id uuid,p_revision integer,p_document jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare saved public.schedule_builds;
begin
  if not shore_private.builder_access(null,true) and public.my_conference_scheduling() is null then
    raise exception 'Only the conference office can save a master schedule.' using errcode='42501';
  end if;
  if jsonb_typeof(p_document) is distinct from 'object'
    or jsonb_typeof(p_document->'setup') is distinct from 'object'
    or jsonb_typeof(p_document->'games') is distinct from 'array' then
    raise exception 'Invalid master schedule.' using errcode='22023';
  end if;
  if p_id is null then
    insert into public.schedule_builds(document) values(p_document) returning * into saved;
  else
    update public.schedule_builds set document=p_document,revision=revision+1,updated_at=now()
      where id=p_id and revision=p_revision and state='draft'
      and (shore_private.builder_access(null,true) or created_by_email=public.my_conference_scheduling()) returning * into saved;
    if saved.id is null then raise exception 'The master changed or was already sent.' using errcode='40001'; end if;
  end if;
  return to_jsonb(saved);
end;
$$;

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

create or replace function shore_private.assignment_school_team()
returns trigger language plpgsql security definer set search_path = '' as $$
declare doc jsonb := new.document; sport_name text; school_team public.teams; matches integer; year integer;
begin
  if (tg_op='INSERT' and not shore_private.builder_access(null,true) and not exists (
      select 1 from public.schedule_builds b where b.id=new.build_id and b.created_by_email=public.my_conference_scheduling()))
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
