-- Runs only in a NEW isolated local database. Includes the earlier handoff permission rehearsal.
\set ON_ERROR_STOP on
\ir schedule-builder-database.sql

alter table public.teams add unique(school_id,sport,gender,level,season), add unique(school_id,id);
alter table public.teams enable row level security;
create function shore_private.can_manage_schedule(p_school text,p_read boolean default false)
returns boolean language sql stable as $$
  select exists(select 1 from public.users where email=shore_private.verified_staff_email()
    and (role='site_admin' or role='ad' and school_id=p_school or p_read and role='conference_office'));
$$;
grant select,insert,delete on public.teams to authenticated;
create policy teams_read on public.teams for select to authenticated using(shore_private.can_manage_schedule(school_id,true));
create policy teams_add on public.teams for insert to authenticated with check(shore_private.can_manage_schedule(school_id));
create policy teams_remove on public.teams for delete to authenticated using(shore_private.can_manage_schedule(school_id));
create table public.team_publications(school_id text,team_id uuid,season_year integer);
create function shore_private.schedule_year(game_date date,season text)
returns integer language sql immutable set search_path='' as $$
  select extract(year from game_date)::integer - case when season='Winter' and extract(month from game_date)<7 then 1 else 0 end;
$$;
\ir ../supabase/migrations/20261209120000_team_seasons.sql

-- Use the actual game saver from the migration. Only its public-snapshot hook is doubled.
alter table public.games add start_time time, add opponent_school_id text, add opponent_directory_slug text,
  add opponent_name text, add home_away text, add location text, add notes text, add game_type text,
  add revision integer default 1;
create table public.game_opponents(game_id uuid,position integer,opponent_school_id text,opponent_directory_slug text,opponent_name text);
create table public.transportation(game_id uuid primary key,bus_departure time,pickup_location text,
  return_time time,early_dismissal_time time,notes text);
grant select,insert,update on public.games,public.transportation,public.game_opponents to authenticated;
create function shore_private.post_saved_game(p_id uuid,p_school text) returns void language sql security definer as $$
  insert into public.published_games values(p_id) on conflict do nothing;
$$;
\ir ../supabase/migrations/20261212131825_builder_school_teams.sql

begin;
insert into public.teams(school_id,sport,gender,level,season)
values('marlboro','  Girls   TENNIS ','Girls','Varsity','Fall'),('marlboro','Tennis','Boys','Varsity','Fall'),
  ('marlboro','Tennis','Girls','JV','Fall'),('marlboro','Tennis','Girls','Varsity','Spring');
select set_config('test.team',(select id::text from public.teams where sport='  Girls   TENNIS '),true);
insert into public.team_seasons(school_id,team_id,season_year) values('marlboro',current_setting('test.team')::uuid,2026);
set local role authenticated;
select set_config('test.email','office@example.test',true);
select set_config('test.master',public.save_schedule_build(null,null,'{"nextId":4,"setup":{"sport":"Tennis","gender":"Girls","level":"Varsity","season":"Fall","year":2027,"division":"A North","meetings":1,"roster":["colts-neck","marlboro","shore-regional"],"dates":["2027-09-08","2027-09-09","2027-09-10"]},"games":[{"id":1,"date":"2027-09-08","home":"colts-neck","away":"marlboro"},{"id":2,"date":"2027-09-09","home":"marlboro","away":"shore-regional"},{"id":3,"date":"2027-09-10","home":"shore-regional","away":"colts-neck"}]}')->>'id',true);
select public.send_schedule_build(current_setting('test.master')::uuid,1);
select public.send_schedule_build(current_setting('test.master')::uuid,1);
select public.test_error('insert into public.teams(school_id,sport,gender,level,season) values(''colts-neck'',''Soccer'',''Girls'',''Varsity'',''Fall'')','42501');
reset role;
select public.test_assert((select count(*)=6 from public.teams),'send creates missing school teams and reuses the legacy identity, distinct from gender/level/season');
select public.test_assert((select count(*)=6 from public.schedule_assignments),'retry creates no duplicate assignments');
select public.test_assert((select count(*)=3 from public.team_seasons where season_year=2027),'each participant gets the sent year once');
select public.test_assert((select count(*)=1 from public.team_seasons where season_year=2026),'earlier team year retained');
select public.test_assert(not exists(select 1 from public.games) and not exists(select 1 from public.published_games),'send remains private');
select public.test_assert(not exists(select 1 from public.schedule_assignments a left join public.teams t
  on t.id=(a.document->>'team_id')::uuid and t.school_id=a.school_id where t.id is null),'every assignment has its owning school team');
select public.test_assert((select bool_and(document->>'team_id'=current_setting('test.team'))
  from public.schedule_assignments where school_id='marlboro'),'Marlboro assignments reuse the legacy varsity fall team');
select public.test_assert(shore_private.builder_team_in_use(current_setting('test.team')::uuid,2027),'pending assignments protect their year');
select public.test_assert(not shore_private.builder_team_in_use(current_setting('test.team')::uuid,2026),'pending assignments do not protect an unrelated year');
set local role authenticated;
select set_config('test.email','marlboro@example.test',true);
select public.test_error(format('delete from public.teams where id=%L',current_setting('test.team')),'23503');
with removed as (delete from public.team_seasons where team_id=current_setting('test.team')::uuid and season_year=2027 returning *)
select public.test_assert(count(*)=0,'pending year cannot be removed through AD access') from removed;
select set_config('test.assignment',(select id::text from public.schedule_assignments where school_id='marlboro' order by document->>'game_date' limit 1),true);
select set_config('test.doc',(select document::text from public.schedule_assignments where id=current_setting('test.assignment')::uuid),true);
select public.save_schedule_assignment(current_setting('test.assignment')::uuid,1,current_setting('test.doc')::jsonb||
  '{"sport":"Swimming","season":"Winter","game_date":"2028-01-10","team_id":"00000000-0000-0000-0000-000000000000","season_year":2099}',false);
reset role;
select public.test_assert((select count(*)=1 from public.teams where school_id='marlboro' and sport='Swimming' and season='Winter'),'private team change resolves its new school team');
select public.test_assert((select (document->>'season_year')::integer=2027 and document->>'team_id'<>'00000000-0000-0000-0000-000000000000'
  from public.schedule_assignments where id=current_setting('test.assignment')::uuid),'winter year and team identity ignore forged metadata');
select public.test_assert(not exists(select 1 from public.games),'private edits create no game');
set local role authenticated;
select public.save_schedule_assignment(current_setting('test.assignment')::uuid,2,current_setting('test.doc')::jsonb||
  '{"school_id":"colts-neck","location":"Courts","start_time":"15:30"}',true);
reset role;
select public.test_assert((select team_id::text=current_setting('test.team') and school_id='marlboro' from public.games),'posting reuses the existing team and forces the owning school');
select public.test_assert((select count(*)=7 from public.teams),'posting creates no duplicate team');
select public.test_assert((select count(*)=1 from public.published_games),'only explicit AD posting creates a public game');
set local role authenticated;
select public.save_staff_game(current_setting('test.doc')::jsonb||'{"sport":"Tennis","game_date":"2027-10-02","location":"Courts","start_time":"15:30"}');
select public.test_error('select public.save_staff_game(''{"school_id":"colts-neck","sport":"Tennis","gender":"Girls","level":"Varsity","season":"Fall"}''::jsonb)','42501');
reset role;
select public.test_assert((select count(*)=7 from public.teams),'ordinary saves reuse a legacy team after the form trims its spelling');
select public.test_assert((select count(*)=2 from public.games where team_id=current_setting('test.team')::uuid),'normal and assignment saves use the same existing team');

-- A late failure must roll back school teams/years/assignments created earlier in the same send.
insert into public.teams(school_id,sport,gender,level,season)
values('marlboro','Basketball','Girls','Varsity','Fall'),('marlboro','Girls Basketball','Girls','Varsity','Fall');
set local role authenticated;
select set_config('test.email','office@example.test',true);
select set_config('test.badmaster',public.save_schedule_build(null,null,'{"nextId":2,"setup":{"sport":"Basketball","gender":"Girls","level":"Varsity","season":"Fall","year":2027,"division":"Test","meetings":1,"roster":["colts-neck","marlboro"],"dates":["2027-10-01"]},"games":[{"id":1,"date":"2027-10-01","home":"colts-neck","away":"marlboro"}]}')->>'id',true);
select public.test_error(format('select public.send_schedule_build(%L,1)',current_setting('test.badmaster')),'22023');
reset role;
select public.test_assert(not exists(select 1 from public.teams where school_id='colts-neck' and sport='Basketball'),'ambiguous identity rolls back all newly created teams');
select public.test_assert(not exists(select 1 from public.schedule_assignments where build_id=current_setting('test.badmaster')::uuid),'failed send creates no assignments');
select public.test_assert((select state='draft' from public.schedule_builds where id=current_setting('test.badmaster')::uuid),'failed send remains draft');
set local role anon;
select public.test_error('select shore_private.team_sport_name(''Tennis'',''Girls'')','42501');
reset role;
rollback;
select 'Builder school team checks passed' as result;
