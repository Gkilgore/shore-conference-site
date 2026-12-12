-- Runs only in a NEW isolated local database: the earlier builder rehearsals, then 20261212202531_builder_send_rules.
-- Fictional schools (Colts Neck, Marlboro, Shore Regional) and a fictional office account; everything rolls back.
\set ON_ERROR_STOP on
\ir builder-school-teams-database.sql
\ir ../supabase/migrations/20261212202531_builder_send_rules.sql

-- Saves a master as the caller, expects the send to be refused with a matching message, and checks it stayed a draft.
create function public.test_rejects(doc jsonb,pattern text) returns void language plpgsql as $$
declare build uuid := (public.save_schedule_build(null,null,doc)->>'id')::uuid;
begin
  begin
    perform public.send_schedule_build(build,1);
  exception when others then
    if sqlstate='22023' and sqlerrm ~ pattern then
      perform public.test_assert((select state='draft' from public.schedule_builds where id=build),'refused send stays a draft: '||pattern);
      return;
    end if;
    raise exception 'Expected 22023 matching "%", got %: %',pattern,sqlstate,sqlerrm;
  end;
  raise exception 'Expected a refusal matching "%", but the master was sent',pattern;
end; $$;
create function public.test_sends(doc jsonb) returns uuid language plpgsql as $$
declare build uuid := (public.save_schedule_build(null,null,doc)->>'id')::uuid;
begin
  perform public.send_schedule_build(build,1);
  return build;
end; $$;

begin;
set local role authenticated;
select set_config('test.email','office@example.test',true);
-- Three meetings per pair, hosts split 2-1, no school with more than two straight home or away games.
select set_config('test.three','{"nextId":10,"setup":{"sport":"Tennis","gender":"Girls","level":"Varsity","season":"Fall","year":2027,
  "division":"A North","meetings":3,"maxStreak":2,"blackouts":[{"date":"2027-10-10","note":"Courts closed"}],
  "roster":["colts-neck","marlboro","shore-regional"],
  "dates":["2027-10-01","2027-10-02","2027-10-03","2027-10-04","2027-10-05","2027-10-06","2027-10-07","2027-10-08","2027-10-09","2027-10-10"]},
  "games":[{"id":1,"date":"2027-10-01","home":"colts-neck","away":"marlboro","locked":false,"pinned":false},
  {"id":2,"date":"2027-10-02","home":"shore-regional","away":"colts-neck","locked":false,"pinned":false},
  {"id":3,"date":"2027-10-03","home":"marlboro","away":"shore-regional","locked":false,"pinned":false},
  {"id":4,"date":"2027-10-04","home":"marlboro","away":"colts-neck","locked":false,"pinned":false},
  {"id":5,"date":"2027-10-05","home":"colts-neck","away":"shore-regional","locked":false,"pinned":false},
  {"id":6,"date":"2027-10-06","home":"shore-regional","away":"marlboro","locked":false,"pinned":false},
  {"id":7,"date":"2027-10-07","home":"colts-neck","away":"marlboro","locked":true,"pinned":true},
  {"id":8,"date":"2027-10-08","home":"shore-regional","away":"colts-neck","locked":false,"pinned":false},
  {"id":9,"date":"2027-10-09","home":"marlboro","away":"shore-regional","locked":false,"pinned":false}]}',true);
-- Same dates, every school balanced 3-3, but each pair hosted 3-0 by one school.
select set_config('test.split',jsonb_set(current_setting('test.three')::jsonb,'{games}','[
  {"id":1,"date":"2027-10-01","home":"colts-neck","away":"marlboro"},{"id":2,"date":"2027-10-02","home":"shore-regional","away":"colts-neck"},
  {"id":3,"date":"2027-10-03","home":"marlboro","away":"shore-regional"},{"id":4,"date":"2027-10-04","home":"colts-neck","away":"marlboro"},
  {"id":5,"date":"2027-10-05","home":"shore-regional","away":"colts-neck"},{"id":6,"date":"2027-10-06","home":"marlboro","away":"shore-regional"},
  {"id":7,"date":"2027-10-07","home":"colts-neck","away":"marlboro"},{"id":8,"date":"2027-10-08","home":"shore-regional","away":"colts-neck"},
  {"id":9,"date":"2027-10-09","home":"marlboro","away":"shore-regional"}]')::text,true);
-- An earlier-builder two-meeting master: no streak or blackout settings, opposite hosts in each pair.
select set_config('test.two','{"nextId":7,"setup":{"sport":"Tennis","gender":"Girls","level":"Varsity","season":"Fall","year":2027,
  "division":"A North","meetings":2,"roster":["colts-neck","marlboro","shore-regional"],
  "dates":["2027-11-01","2027-11-02","2027-11-03","2027-11-04","2027-11-05","2027-11-06"]},
  "games":[{"id":1,"date":"2027-11-01","home":"colts-neck","away":"marlboro"},{"id":2,"date":"2027-11-02","home":"shore-regional","away":"colts-neck"},
  {"id":3,"date":"2027-11-03","home":"marlboro","away":"shore-regional"},{"id":4,"date":"2027-11-04","home":"marlboro","away":"colts-neck"},
  {"id":5,"date":"2027-11-05","home":"colts-neck","away":"shore-regional"},{"id":6,"date":"2027-11-06","home":"shore-regional","away":"marlboro"}]}',true);

-- New hard rules refuse the send and leave the master a draft.
select public.test_rejects(jsonb_set(current_setting('test.three')::jsonb,'{setup,maxStreak}','1'),'consecutive home or away games');
select public.test_rejects(jsonb_set(current_setting('test.three')::jsonb,'{setup,blackouts}','[{"date":"2027-10-05","note":"Closure"}]'),'blackout date');
select public.test_rejects(current_setting('test.split')::jsonb,'home/away balance');
select public.test_rejects(jsonb_set(current_setting('test.split')::jsonb,'{setup,maxStreak}','null'),'home/away balance');
-- The two-meeting rule is unchanged: both games at one school is refused even when season totals balance.
select public.test_rejects(jsonb_set(current_setting('test.two')::jsonb,'{games}','[
  {"id":1,"date":"2027-11-01","home":"colts-neck","away":"marlboro"},{"id":2,"date":"2027-11-02","home":"shore-regional","away":"colts-neck"},
  {"id":3,"date":"2027-11-03","home":"marlboro","away":"shore-regional"},{"id":4,"date":"2027-11-04","home":"colts-neck","away":"marlboro"},
  {"id":5,"date":"2027-11-05","home":"shore-regional","away":"colts-neck"},{"id":6,"date":"2027-11-06","home":"marlboro","away":"shore-regional"}]'),'home/away balance');
-- Malformed settings are refused, not ignored.
select public.test_rejects(jsonb_set(current_setting('test.three')::jsonb,'{setup,maxStreak}',v::jsonb),'^Check the home/away streak limit')
  from unnest(array['"2"','2.5','181','-1','true']) v;
select public.test_rejects(jsonb_set(current_setting('test.three')::jsonb,'{setup,blackouts}',v::jsonb),'^Check the blackout dates')
  from unnest(array['{"date":"2027-10-05"}','[{"day":"2027-10-05"}]','["2027-10-05"]','"2027-10-05"']) v;
select public.test_rejects(jsonb_set(current_setting('test.three')::jsonb,'{setup,meetings}','181'),'^Complete the team');
-- The 3,000-game limit counts the whole draw: 48 schools at three meetings is 3,384 games; at two, 2,256 passes this check.
reset role;
insert into public.schools(slug,name) select 'qa-'||i,'QA School '||i from generate_series(1,45) i;
set local role authenticated;
select set_config('test.big',jsonb_set(jsonb_set(current_setting('test.three')::jsonb,'{setup,roster}',(select jsonb_agg(x) from
  (select unnest(array['colts-neck','marlboro','shore-regional']) x union all select 'qa-'||i from generate_series(1,45) i) s)),'{games}','[]')::text,true);
select public.test_rejects(current_setting('test.big')::jsonb,'3,000-game limit');
select public.test_rejects(jsonb_set(current_setting('test.big')::jsonb,'{setup,meetings}','2'),'^Check matchup identities');

-- Valid masters send: three meetings with an unused blackout, an earlier two-meeting master, and a one-meeting master with explicit empty settings.
select set_config('test.sent3',public.test_sends(current_setting('test.three')::jsonb)::text,true);
select public.test_sends(current_setting('test.two')::jsonb);
select public.test_sends('{"nextId":4,"setup":{"sport":"Tennis","gender":"Girls","level":"Varsity","season":"Fall","year":2027,"division":"A North",
  "meetings":1,"maxStreak":0,"blackouts":[],"roster":["colts-neck","marlboro","shore-regional"],"dates":["2027-09-08","2027-09-09","2027-09-10"]},
  "games":[{"id":1,"date":"2027-09-08","home":"colts-neck","away":"marlboro"},{"id":2,"date":"2027-09-09","home":"marlboro","away":"shore-regional"},
  {"id":3,"date":"2027-09-10","home":"shore-regional","away":"colts-neck"}]}');
reset role;
select public.test_assert((select count(*)=3 from public.schedule_builds where state='sent'),'three valid masters sent');
select public.test_assert((select count(*)=36 from public.schedule_assignments),'18 + 12 + 6 private assignments');
select public.test_assert(not exists(select 1 from public.schedule_assignments a join public.schedule_builds b on b.id=a.build_id where b.state<>'sent'),
  'refused masters created no assignments');
select public.test_assert((select count(*)=6 and count(*) filter (where document->>'home_away'='Home')=3 from public.schedule_assignments
  where build_id=current_setting('test.sent3')::uuid and school_id='marlboro'),'three-meeting master gives Marlboro 3 home and 3 away');
select public.test_assert(not exists(select 1 from public.games) and not exists(select 1 from public.published_games),'sending stays private');
rollback;
select 'Builder send rule checks passed' as result;
