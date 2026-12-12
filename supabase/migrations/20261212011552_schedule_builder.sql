-- Shared division masters and private, school-owned assignments.
-- Pending production approval; rehearse separately before applying.
-- Does not change existing games, save_staff_game, posting defaults, users, or authentication.

create table public.schedule_builds (
  id uuid primary key default gen_random_uuid(),
  revision integer not null default 1 check (revision > 0),
  state text not null default 'draft' check (state in ('draft','sent')),
  document jsonb not null check (jsonb_typeof(document) = 'object' and octet_length(document::text) <= 2097152),
  updated_at timestamptz not null default now(),
  sent_at timestamptz
);
create table public.schedule_assignments (
  id uuid primary key default gen_random_uuid(),
  build_id uuid not null references public.schedule_builds(id),
  match_id integer not null check (match_id > 0),
  school_id text not null references public.schools(slug),
  revision integer not null default 1 check (revision > 0),
  document jsonb not null check (jsonb_typeof(document) = 'object' and octet_length(document::text) <= 65536),
  game_id uuid references public.games(id) on delete set null,
  posted_at timestamptz,
  created_at timestamptz not null default now(),
  unique (build_id,match_id,school_id)
);
create index schedule_assignments_school on public.schedule_assignments(school_id,created_at);
alter table public.schedule_builds enable row level security;
alter table public.schedule_assignments enable row level security;
revoke all on public.schedule_builds, public.schedule_assignments from public,anon,authenticated;
grant select on public.schedule_builds, public.schedule_assignments to authenticated;

-- Explicit current invitation checks also apply inside privileged functions.
create function shore_private.builder_access(p_school text default null, p_office boolean default false)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.users u where u.email = shore_private.verified_staff_email()
    and (u.role = 'site_admin' or (p_office and u.role = 'conference_office')
      or (not p_office and u.role = 'ad' and u.school_id = p_school)));
$$;
revoke all on function shore_private.builder_access(text,boolean) from public,anon;
grant execute on function shore_private.builder_access(text,boolean) to authenticated;
create policy builder_office_read on public.schedule_builds for select to authenticated
  using (shore_private.builder_access(null,true));
create policy builder_school_read on public.schedule_assignments for select to authenticated
  using (shore_private.builder_access(school_id,false));

create function shore_private.save_schedule_build(p_id uuid,p_revision integer,p_document jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare saved public.schedule_builds;
begin
  if not shore_private.builder_access(null,true) then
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
      where id=p_id and revision=p_revision and state='draft' returning * into saved;
    if saved.id is null then raise exception 'The master changed or was already sent.' using errcode='40001'; end if;
  end if;
  return to_jsonb(saved);
end;
$$;

create function shore_private.send_schedule_build(p_id uuid,p_revision integer)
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
    where g.status<>'Canceled' and lower(t.sport)=lower(setup->>'sport')
      and t.gender=setup->>'gender' and t.level=setup->>'level') then
    raise exception 'A participating team already has a school game on a selected matchup date. Resolve that conflict before sending.' using errcode='22023';
  end if;
  if exists(select 1 from public.schedule_builds b
    cross join lateral jsonb_to_recordset(b.document->'games') as old(date text,home text,away text)
    join jsonb_to_recordset(matches) as new(date text,home text,away text)
      on old.date=new.date and (old.home in (new.home,new.away) or old.away in (new.home,new.away))
    where b.state='sent' and lower(b.document->'setup'->>'sport')=lower(setup->>'sport')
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

create function shore_private.save_schedule_assignment(p_id uuid,p_revision integer,p_document jsonb,p_post boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare assignment public.schedule_assignments; doc jsonb; saved_game uuid;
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
  -- The owner and a fresh game identity always come from the locked assignment, never the browser.
  doc := (p_document - 'id' - 'revision' - 'team_id' - 'import_batch') || jsonb_build_object('school_id',assignment.school_id);
  if coalesce(doc->>'gender','') not in ('Girls','Boys','Coed')
    or coalesce(doc->>'level','') not in ('Varsity','JV','Freshman')
    or coalesce(doc->>'season','') not in ('Fall','Winter','Spring')
    or coalesce(length(btrim(doc->>'sport')),0) not between 1 and 60
    or coalesce(doc->>'home_away','') not in ('Home','Away')
    or coalesce(doc->>'game_date','') !~ '^\d{4}-\d{2}-\d{2}$'
    or (doc->>'game_date')::date::text <> doc->>'game_date' then
    raise exception 'Check the team, date and home/away.' using errcode='22023';
  end if;
  if p_post then
    if exists(select 1 from public.games g join public.teams t on t.id=g.team_id
      where g.school_id=assignment.school_id and g.game_date=(doc->>'game_date')::date and g.status<>'Canceled'
        and lower(t.sport)=lower(doc->>'sport') and t.gender=doc->>'gender' and t.level=doc->>'level') then
      raise exception 'This team already has a game on that date. Check the school schedule before posting.' using errcode='22023';
    end if;
    -- Existing save validates details and posts only this school's game; nothing is saved on receipt or private edits.
    saved_game := public.save_staff_game(doc);
  end if;
  update public.schedule_assignments set document=doc,revision=revision+1,game_id=saved_game,
    posted_at=case when p_post then now() else null end where id=assignment.id returning * into assignment;
  return jsonb_build_object('id',assignment.id,'revision',assignment.revision,'game_id',assignment.game_id);
end;
$$;

revoke all on function shore_private.save_schedule_build(uuid,integer,jsonb),
  shore_private.send_schedule_build(uuid,integer),shore_private.save_schedule_assignment(uuid,integer,jsonb,boolean) from public,anon;
grant execute on function shore_private.save_schedule_build(uuid,integer,jsonb),
  shore_private.send_schedule_build(uuid,integer),shore_private.save_schedule_assignment(uuid,integer,jsonb,boolean) to authenticated;

create function public.save_schedule_build(p_id uuid,p_revision integer,p_document jsonb)
returns jsonb language sql set search_path='' as $$ select shore_private.save_schedule_build(p_id,p_revision,p_document); $$;
create function public.send_schedule_build(p_id uuid,p_revision integer)
returns jsonb language sql set search_path='' as $$ select shore_private.send_schedule_build(p_id,p_revision); $$;
create function public.save_schedule_assignment(p_id uuid,p_revision integer,p_document jsonb,p_post boolean default false)
returns jsonb language sql set search_path='' as $$ select shore_private.save_schedule_assignment(p_id,p_revision,p_document,p_post); $$;
revoke all on function public.save_schedule_build(uuid,integer,jsonb),public.send_schedule_build(uuid,integer),
  public.save_schedule_assignment(uuid,integer,jsonb,boolean) from public,anon;
grant execute on function public.save_schedule_build(uuid,integer,jsonb),public.send_schedule_build(uuid,integer),
  public.save_schedule_assignment(uuid,integer,jsonb,boolean) to authenticated;

-- Only sent master values may appear as conference defaults for schools without AD access.
-- Never exposes assignment edits, school calendars, or transportation. A linked public school game supersedes its default.
create function shore_private.read_schedule_builder_defaults()
returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id','builder-'||b.id::text||'-'||m.id::text,
    'home',m.home,'away',m.away,'date',m.date,'sport',b.document->'setup'->>'sport',
    'gender',b.document->'setup'->>'gender','level',b.document->'setup'->>'level',
    'season',b.document->'setup'->>'season','revision',b.revision,'updated_at',b.sent_at)), '[]'::jsonb)
  from public.schedule_builds b cross join lateral jsonb_to_recordset(b.document->'games') as m(id integer,date text,home text,away text)
  where b.state='sent'
    and (not exists(select 1 from public.users u where u.role='ad' and u.school_id=m.home)
      or not exists(select 1 from public.users u where u.role='ad' and u.school_id=m.away))
    and not exists(select 1 from public.schedule_assignments a join public.published_games p on p.id=a.game_id
      where a.build_id=b.id and a.match_id=m.id);
$$;
revoke all on function shore_private.read_schedule_builder_defaults() from public;
-- The public-calendar Edge Function reads this as service_role, which inherits no anon/authenticated grants.
grant execute on function shore_private.read_schedule_builder_defaults() to anon,authenticated,service_role;
create function public.read_schedule_builder_defaults()
returns jsonb language sql stable set search_path='' as $$ select shore_private.read_schedule_builder_defaults(); $$;
revoke all on function public.read_schedule_builder_defaults() from public;
grant execute on function public.read_schedule_builder_defaults() to anon,authenticated,service_role;
