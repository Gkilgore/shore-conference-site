-- Rehearses builder permissions in an EMPTY, isolated local PostgreSQL database, never the site project.
\set ON_ERROR_STOP on
do $$ begin
  if not exists(select 1 from pg_roles where rolname='anon') then create role anon; end if;
  if not exists(select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
  if not exists(select 1 from pg_roles where rolname='service_role') then create role service_role; end if;
end; $$;
create schema shore_private;
-- Matches production: anon has no shore_private usage, and service_role inherits nothing from anon/authenticated.
grant usage on schema shore_private to authenticated,service_role;
create table public.schools(slug text primary key,name text,is_conference_member boolean default true);
create table public.users(email text,role text,school_id text);
alter table public.users enable row level security;
create policy own_invitation on public.users for select to authenticated using(email=current_setting('test.email',true));
grant select on public.users to authenticated;
create function shore_private.verified_staff_email() returns text language sql stable as $$ select current_setting('test.email',true); $$;
create table public.teams(id uuid primary key default gen_random_uuid(),school_id text,sport text,gender text,level text,season text);
create table public.games(id uuid primary key default gen_random_uuid(),school_id text,team_id uuid,game_date date,status text);
create table public.published_games(id uuid primary key);
-- Existing normal-save boundary: records a posted school game. This is deliberately a double, not a claim to test the whole live saver.
create function public.save_staff_game(input jsonb) returns uuid language plpgsql as $$
declare team uuid; saved uuid;
begin
  if coalesce(length(input->>'location'),0)=0 or input->>'start_time' is null then raise exception 'Complete details'; end if;
  insert into public.teams(school_id,sport,gender,level,season) values(input->>'school_id',input->>'sport',input->>'gender',input->>'level',input->>'season') returning id into team;
  insert into public.games(school_id,team_id,game_date,status) values(input->>'school_id',team,(input->>'game_date')::date,input->>'status') returning id into saved;
  insert into public.published_games values(saved);
  return saved;
end; $$;
insert into public.schools(slug,name) values('colts-neck','Colts Neck'),('marlboro','Marlboro'),('shore-regional','Shore Regional');
insert into public.users values('office@example.test','conference_office',null),('marlboro@example.test','ad','marlboro'),('colts@example.test','ad','colts-neck');
\ir ../supabase/migrations/20261212011552_schedule_builder.sql
create function public.test_assert(ok boolean,label text) returns void language plpgsql as $$
begin if ok is distinct from true then raise exception 'FAILED: %',label; end if; end; $$;
create function public.test_error(query text,expected text) returns void language plpgsql as $$
begin
  begin execute query; exception when others then
    if sqlstate=expected then return; end if;
    raise exception 'Expected %, got %: %',expected,sqlstate,sqlerrm;
  end;
  raise exception 'Expected error %, but request succeeded: %',expected,query;
end; $$;
begin;
set local role authenticated;
select set_config('test.email','office@example.test',true);
select set_config('test.build',public.save_schedule_build(null,null,'{"nextId":4,"setup":{"sport":"Tennis","gender":"Girls","level":"Varsity","season":"Fall","year":2027,"division":"A North","meetings":1,"roster":["colts-neck","marlboro","shore-regional"],"dates":["2027-09-08","2027-09-09","2027-09-10"]},"games":[{"id":1,"date":"2027-09-08","home":"colts-neck","away":"marlboro"},{"id":2,"date":"2027-09-09","home":"marlboro","away":"shore-regional"},{"id":3,"date":"2027-09-10","home":"shore-regional","away":"colts-neck"}]}')->>'id',true);
select public.test_assert((select count(*)=1 from public.schedule_builds),'office reads masters');
select public.test_error('update public.schedule_builds set revision=99','42501');
select public.test_error(format('select public.send_schedule_build(%L,99)',current_setting('test.build')),'40001');
-- A malformed pairing must leave the master unsent and create no assignments.
select set_config('test.bad',public.save_schedule_build(null,null,(select jsonb_set(document,'{games,1,date}','"2027-09-08"') from public.schedule_builds where id=current_setting('test.build')::uuid))->>'id',true);
select public.test_error(format('select public.send_schedule_build(%L,1)',current_setting('test.bad')),'22023');
select public.test_assert((select state='draft' from public.schedule_builds where id=current_setting('test.bad')::uuid),'failed send preserves draft');
select public.send_schedule_build(current_setting('test.build')::uuid,1);
select public.send_schedule_build(current_setting('test.build')::uuid,1);
select public.test_assert((select count(*)=0 from public.schedule_assignments),'office cannot read private AD details');
select set_config('test.duplicate',public.save_schedule_build(null,null,(select document from public.schedule_builds where id=current_setting('test.build')::uuid))->>'id',true);
select public.test_error(format('select public.send_schedule_build(%L,1)',current_setting('test.duplicate')),'22023');
select public.test_error(format('select public.save_schedule_build(%L,1,%L)',current_setting('test.build'),(select document::text from public.schedule_builds where id=current_setting('test.build')::uuid)),'40001');
reset role;
select public.test_assert((select count(*)=6 from public.schedule_assignments),'atomic two-school send and retry without duplication');
select public.test_assert((select count(*)=0 from public.games),'send creates no school games');
select public.test_assert(jsonb_array_length(public.read_schedule_builder_defaults())=2,'only non-platform opponents get defaults');
set local role authenticated;
select set_config('test.email','marlboro@example.test',true);
select public.test_assert((select count(*)=2 from public.schedule_assignments),'AD sees own assignments');
select public.test_assert((select count(*)=0 from public.schedule_builds),'AD cannot read whole master');
select public.test_error('select public.save_schedule_build(null,null,''{"setup":{},"games":[]}''::jsonb)','42501');
select set_config('test.assignment',(select id::text from public.schedule_assignments where document->>'home_away'='Away'),true);
select set_config('test.doc',(select document::text from public.schedule_assignments where id=current_setting('test.assignment')::uuid),true);
select public.save_schedule_assignment(current_setting('test.assignment')::uuid,1,current_setting('test.doc')::jsonb,false);
select public.test_error(format('select public.save_schedule_assignment(%L,1,%L,false)',current_setting('test.assignment'),current_setting('test.doc')),'40001');
reset role;
select public.test_assert((select count(*)=0 from public.games),'private save creates no school or public game');
select set_config('test.foreign',(select id::text from public.schedule_assignments where school_id='colts-neck' limit 1),true);
set local role authenticated;
select public.test_error(format('select public.save_schedule_assignment(%L,1,%L,false)',current_setting('test.foreign'),current_setting('test.doc')),'42501');
select public.save_schedule_assignment(current_setting('test.assignment')::uuid,2,current_setting('test.doc')::jsonb||'{"school_id":"colts-neck","start_time":"15:30","location":"Courts","id":"11111111-1111-1111-1111-111111111111"}',true);
reset role;
select public.test_assert((select count(*)=1 from public.games where school_id='marlboro'),'explicit post forces assignment owner and fresh identity');
select public.test_assert((select count(*)=1 from public.published_games),'only explicit post crosses normal save boundary');
set local role authenticated;
select public.test_error(format('select public.save_schedule_assignment(%L,2,%L,true)',current_setting('test.assignment'),current_setting('test.doc')),'40001');
reset role;
delete from public.users where email='marlboro@example.test';
set local role authenticated;
select public.test_assert((select count(*)=0 from public.schedule_assignments),'removed invitation loses assignment access');
select public.test_error(format('select public.save_schedule_assignment(%L,3,%L,false)',current_setting('test.assignment'),current_setting('test.doc')),'42501');
reset role;
set local role anon;
select public.test_error('select * from public.schedule_assignments','42501');
select public.test_error('select * from public.schedule_builds','42501');
select public.test_error('select public.save_schedule_build(null,null,''{}''::jsonb)','42501');
reset role;
-- The public-calendar Edge Function reads defaults as service_role; a denial would take the conference calendar down.
set local role service_role;
select public.test_assert(jsonb_typeof(public.read_schedule_builder_defaults())='array','calendar function reads only the approved default projection');
reset role;
rollback;
select 'Schedule Builder isolation checks passed' as result;
