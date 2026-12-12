-- Runs only in a NEW isolated local database: the earlier builder rehearsals, then 20261212211249_boys_and_girls_schedules.
-- Fictional schools and accounts; everything rolls back.
\set ON_ERROR_STOP on
\ir builder-send-rules-database.sql
\ir ../supabase/migrations/20261212211249_boys_and_girls_schedules.sql

begin;
set local role authenticated;
select set_config('test.email','office@example.test',true);
select set_config('test.both',public.test_sends('{"nextId":4,"setup":{"sport":"Swimming","gender":"Boys and Girls","level":"Varsity",
  "season":"Winter","year":2027,"division":"A","meetings":1,"maxStreak":3,"blackouts":[],"roster":["colts-neck","marlboro","shore-regional"],
  "dates":["2027-12-08","2027-12-09","2027-12-10"]},"games":[{"id":1,"date":"2027-12-08","home":"colts-neck","away":"marlboro"},
  {"id":2,"date":"2027-12-09","home":"marlboro","away":"shore-regional"},{"id":3,"date":"2027-12-10","home":"shore-regional","away":"colts-neck"}]}')::text,true);
-- The girls' teams already have these matchups: a girls-only master on the same date is refused.
select public.test_rejects('{"nextId":2,"setup":{"sport":"Swimming","gender":"Girls","level":"Varsity","season":"Winter","year":2027,"division":"A",
  "meetings":1,"roster":["colts-neck","marlboro"],"dates":["2027-12-08"]},"games":[{"id":1,"date":"2027-12-08","home":"marlboro","away":"colts-neck"}]}',
  'already has sent assignments');
reset role;
select public.test_assert((select count(*)=12 from public.schedule_assignments where build_id=current_setting('test.both')::uuid),
  'each school gets a boys and a girls assignment for every matchup');
select public.test_assert((select bool_and(team_gender=document->>'gender') from public.schedule_assignments where build_id=current_setting('test.both')::uuid),
  'each assignment carries its own team gender');
select public.test_assert((select count(*)=6 from public.teams where sport='Swimming' and level='Varsity' and season='Winter'),
  'boys and girls swimming teams exist for all three schools');

-- An AD's private save of the boys' assignment fills in the girls' assignment too; each keeps its gender.
set local role authenticated;
select set_config('test.email','marlboro@example.test',true);
select public.test_assert((select count(*)=4 from public.schedule_assignments),'Marlboro sees its four assignments');
select set_config('test.boys',(select id::text from public.schedule_assignments where match_id=1 and team_gender='Boys'),true);
select set_config('test.girls',(select id::text from public.schedule_assignments where match_id=1 and team_gender='Girls'),true);
select set_config('test.doc',(select document::text from public.schedule_assignments where id=current_setting('test.boys')::uuid),true);
select public.test_assert((public.save_schedule_assignment(current_setting('test.boys')::uuid,1,
  current_setting('test.doc')::jsonb||'{"gender":"Girls","location":"Natatorium","notes":"Bring both rosters"}',false)->'partner'->>'revision')='2',
  'a private save reports the partner it updated');
select public.test_assert((select document->>'gender'='Boys' and document->>'location'='Natatorium' and revision=2
  from public.schedule_assignments where id=current_setting('test.boys')::uuid),'the boys assignment keeps its gender');
select public.test_assert((select document->>'gender'='Girls' and document->>'location'='Natatorium' and document->>'notes'='Bring both rosters'
  and revision=2 and posted_at is null from public.schedule_assignments where id=current_setting('test.girls')::uuid),'the girls assignment gets the same details');
reset role;
select public.test_assert(not exists(select 1 from public.games),'private saves create no games');

-- Posting from the girls' side posts both teams' games.
set local role authenticated;
select set_config('test.gdoc',(select document::text from public.schedule_assignments where id=current_setting('test.girls')::uuid),true);
select public.save_schedule_assignment(current_setting('test.girls')::uuid,2,current_setting('test.gdoc')::jsonb||'{"start_time":"16:00"}',true);
reset role;
select public.test_assert((select count(*)=2 and count(distinct t.gender)=2 from public.games g join public.teams t on t.id=g.team_id
  where g.school_id='marlboro' and g.game_date='2027-12-08'),'one posted game for each team');
select public.test_assert((select count(*)=2 from public.published_games),'both games are published');
select public.test_assert((select bool_and(posted_at is not null and game_id is not null) from public.schedule_assignments
  where id in (current_setting('test.boys')::uuid,current_setting('test.girls')::uuid)),'both assignments are marked posted');

-- A girls' game already on the next date blocks posting the pair, and neither assignment is posted.
insert into public.games(school_id,team_id,game_date,status) select 'marlboro',id,'2027-12-09','Scheduled' from public.teams
  where school_id='marlboro' and sport='Swimming' and gender='Girls' and level='Varsity' and season='Winter';
set local role authenticated;
select set_config('test.boys2',(select id::text from public.schedule_assignments where match_id=2 and team_gender='Boys'),true);
select set_config('test.doc2',(select document::text from public.schedule_assignments where id=current_setting('test.boys2')::uuid),true);
select public.test_error(format('select public.save_schedule_assignment(%L,1,%L,true)',current_setting('test.boys2'),
  current_setting('test.doc2')::jsonb||'{"location":"Pool","start_time":"16:00"}'),'22023');
reset role;
select public.test_assert(not exists(select 1 from public.schedule_assignments where match_id=2 and school_id='marlboro' and posted_at is not null),
  'neither team is posted when one has a conflict');

-- A single-team master still makes one assignment per school and matchup, with no partner.
set local role authenticated;
select set_config('test.email','office@example.test',true);
select set_config('test.single',public.test_sends('{"nextId":2,"setup":{"sport":"Tennis","gender":"Girls","level":"Varsity","season":"Fall",
  "year":2027,"division":"A","meetings":1,"roster":["colts-neck","marlboro"],"dates":["2027-09-20"]},
  "games":[{"id":1,"date":"2027-09-20","home":"marlboro","away":"colts-neck"}]}')::text,true);
select set_config('test.email','marlboro@example.test',true);
select set_config('test.one',(select id::text from public.schedule_assignments where build_id=current_setting('test.single')::uuid),true);
select public.test_assert(public.save_schedule_assignment(current_setting('test.one')::uuid,1,
  (select document from public.schedule_assignments where id=current_setting('test.one')::uuid),false)->'partner' is null,'a single-team assignment has no partner');
reset role;
select public.test_assert((select count(*)=2 and bool_and(team_gender='Girls') from public.schedule_assignments
  where build_id=current_setting('test.single')::uuid),'a single-team master makes one assignment per school');
-- The key now includes the team: the same team cannot be assigned twice for one school and matchup.
select set_config('test.email','office@example.test',true);
select public.test_error(format('insert into public.schedule_assignments(build_id,match_id,school_id,team_gender,document)
  select build_id,match_id,school_id,team_gender,document from public.schedule_assignments where id=%L',current_setting('test.one')),'23505');
rollback;
select 'Boys and Girls schedule checks passed' as result;
