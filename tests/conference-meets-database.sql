-- Runs only in a NEW isolated local database: the earlier builder rehearsals, then 20261212214156_conference_meets.
-- Fictional schools and accounts; everything rolls back.
\set ON_ERROR_STOP on
\ir builder-school-teams-database.sql
\ir ../supabase/migrations/20261212214156_conference_meets.sql

begin;
select set_config('test.meet','{"title":"  Shore Conference Championship ","sport":"Track","gender":"Boys and Girls","level":"Varsity",
  "season":"Spring","schools":["colts-neck","marlboro","shore-regional"],"notes":"Field events start at 9.",
  "days":[{"id":"d1","date":"2027-05-14","start_time":"15:00","location":"Central Regional","status":"Scheduled"},
    {"id":"d2","date":"2027-05-15","start_time":"09:00","location":"Central Regional"}]}',true);
set local role authenticated;
select set_config('test.email','office@example.test',true);
select set_config('test.saved',public.save_conference_meet(null,null,current_setting('test.meet')::jsonb)::text,true);
select public.test_assert((current_setting('test.saved')::jsonb->>'revision')='1','the office posts a meet');
select public.test_assert((current_setting('test.saved')::jsonb->'document'->>'title')='Shore Conference Championship','the title is trimmed');
select public.test_assert((current_setting('test.saved')::jsonb->'document'->'days'->1->>'status')='Scheduled','a day without a status is scheduled');
select public.test_assert((current_setting('test.saved')::jsonb->>'updated_by')='office@example.test','the poster is recorded');
-- Moving a day keeps its identity; a stale tab cannot overwrite the change.
select set_config('test.id',current_setting('test.saved')::jsonb->>'id',true);
select public.test_assert((public.save_conference_meet(current_setting('test.id')::uuid,1,
  jsonb_set(current_setting('test.meet')::jsonb,'{days,1,date}','"2027-05-17"'))->>'revision')='2','the office moves a day');
select public.test_error(format('select public.save_conference_meet(%L,1,%L)',current_setting('test.id'),current_setting('test.meet')),'40001');
-- A meet must name real conference schools, one to ten real days with their own identities, and a listed sport.
select public.test_error(format('select public.save_conference_meet(null,null,%L)',jsonb_set(current_setting('test.meet')::jsonb,'{schools}',v::jsonb)),'22023')
  from unnest(array['["nowhere"]','[]','["marlboro","marlboro"]']) v;
select public.test_error(format('select public.save_conference_meet(null,null,%L)',jsonb_set(current_setting('test.meet')::jsonb,p::text[],v::jsonb)),'22023')
  from (values ('{days}','[]'),('{days,0,date}','"2027-02-30"'),('{days,1,id}','"d1"'),('{days,0,start_time}','"3pm"'),
    ('{days,0,status}','"Moved"'),('{sport}','"Quidditch"'),('{gender}','"Mixed"'),('{title}','" "')) t(p,v);
-- ADs and visitors read meets but cannot post, change or remove them.
select set_config('test.email','marlboro@example.test',true);
select public.test_assert((select count(*)=1 from public.conference_meets),'an AD reads meets');
select public.test_error(format('select public.save_conference_meet(null,null,%L)',current_setting('test.meet')),'42501');
select public.test_error(format('select public.delete_conference_meet(%L,2)',current_setting('test.id')),'42501');
select public.test_error('insert into public.conference_meets(document) values (''{}'')','42501');
reset role;
set local role anon;
select public.test_assert((select count(*)=1 from public.conference_meets),'the public calendar reads meets');
select public.test_error(format('select public.save_conference_meet(null,null,%L)',current_setting('test.meet')),'42501');
reset role;
-- The office removes it with the current revision only.
set local role authenticated;
select set_config('test.email','office@example.test',true);
select public.test_error(format('select public.delete_conference_meet(%L,1)',current_setting('test.id')),'40001');
select public.delete_conference_meet(current_setting('test.id')::uuid,2);
select public.test_assert((select count(*)=0 from public.conference_meets),'the meet is removed');
reset role;
rollback;
select 'Conference meet checks passed' as result;
