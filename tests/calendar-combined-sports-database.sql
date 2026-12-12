-- Runs only in a NEW isolated local database: the earlier builder rehearsals, then 20261212212619_calendar_combined_sports.
-- Fictional accounts; everything rolls back.
\set ON_ERROR_STOP on
\ir boys-and-girls-database.sql
\ir ../supabase/migrations/20261212212619_calendar_combined_sports.sql

begin;
select public.test_assert((select array_agg(sport order by sport) = array['Bowling','Cross Country','Fencing','Swimming','Track','Wrestling']
  from public.calendar_combined_sports),'the list starts with the meet sports');
set local role anon;
select public.test_assert((select count(*)=6 from public.calendar_combined_sports),'the public calendar can read the list');
select public.test_error('insert into public.calendar_combined_sports(sport) values (''Basketball'')','42501');
reset role;
set local role authenticated;
select set_config('test.email','marlboro@example.test',true);
select public.test_error('insert into public.calendar_combined_sports(sport) values (''Basketball'')','42501');
with removed as (delete from public.calendar_combined_sports where sport='Swimming' returning *)
select public.test_assert(count(*)=0,'an AD cannot remove a sport') from removed;
select set_config('test.email','office@example.test',true);
insert into public.calendar_combined_sports(sport) values ('Basketball');
select public.test_assert((select updated_by='office@example.test' from public.calendar_combined_sports where sport='Basketball'),'the office adds a sport and is recorded');
with removed as (delete from public.calendar_combined_sports where sport='Wrestling' returning *)
select public.test_assert(count(*)=1,'the office removes a sport') from removed;
select public.test_error('insert into public.calendar_combined_sports(sport) values (''basketball'')','23514');
select public.test_error('insert into public.calendar_combined_sports(sport) values (''Boys Swimming'')','23514');
reset role;
rollback;
select 'Combined sports checks passed' as result;
