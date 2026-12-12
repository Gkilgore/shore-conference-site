-- Hosted checks for 20261212211249_boys_and_girls_schedules. Run ONLY on ShoreConfNJ-Test (jqjkunlfuvfalsgwmyof) after the
-- migration is installed. Uses the fictional @qa.test office and Marlboro AD accounts and fictional 2031 dates. It always
-- ends with a CHECKS error that reports the results; raising it rolls back every change. Never run it against production.
do $chk$
declare
  r jsonb := '[]'; u_office uuid := 'c120ecd4-cd64-4ec2-ac94-5ffdff9b7d73'; u_marl uuid := 'a1f2c252-e4c8-4ced-9e77-db19cc998d27';
  b uuid; boys public.schedule_assignments; girls public.schedule_assignments; res jsonb; n int;
begin
  perform set_config('request.jwt.claims',jsonb_build_object('sub',u_office,'role','authenticated')::text,true);
  execute 'set local role authenticated';
  b := (public.save_schedule_build(null,null,'{"nextId":3,"setup":{"sport":"Swimming","gender":"Boys and Girls","level":"Varsity","season":"Winter",
    "year":2031,"division":"QA Boys and Girls","meetings":2,"roster":["marlboro","colts-neck"],"dates":["2031-12-08","2031-12-10"]},
    "games":[{"id":1,"date":"2031-12-08","home":"marlboro","away":"colts-neck"},{"id":2,"date":"2031-12-10","home":"colts-neck","away":"marlboro"}]}'::jsonb)->>'id')::uuid;
  perform public.send_schedule_build(b,1);
  r := r || jsonb_build_object('t','Boys and Girls master sends','ok',(select state='sent' from public.schedule_builds where id=b));
  perform set_config('request.jwt.claims',jsonb_build_object('sub',u_marl,'role','authenticated')::text,true);
  select count(*) into n from public.schedule_assignments where build_id=b;
  r := r || jsonb_build_object('t','Marlboro AD sees a boys and a girls assignment per matchup','ok',n=4,'got',n);
  select * into boys from public.schedule_assignments where build_id=b and match_id=1 and team_gender='Boys';
  select * into girls from public.schedule_assignments where build_id=b and match_id=1 and team_gender='Girls';
  res := public.save_schedule_assignment(boys.id,boys.revision,boys.document||'{"location":"QA Natatorium","notes":"QA both teams","gender":"Girls"}',false);
  select * into boys from public.schedule_assignments where id=boys.id;
  select * into girls from public.schedule_assignments where id=girls.id;
  r := r || jsonb_build_object('t','private save fills in the girls assignment; genders stay put','ok',
    girls.document->>'location'='QA Natatorium' and girls.document->>'gender'='Girls' and boys.document->>'gender'='Boys'
    and girls.posted_at is null and res ? 'partner');
  res := public.save_schedule_assignment(girls.id,girls.revision,girls.document||'{"start_time":"16:00"}',true);
  select count(*) into n from public.schedule_assignments where id in (boys.id,girls.id) and posted_at is not null and game_id is not null;
  r := r || jsonb_build_object('t','posting from the girls side posts both','ok',n=2 and res->'partner'->>'game_id' is not null);
  select count(*) into n from public.games g join public.teams t on t.id=g.team_id
    where g.school_id='marlboro' and g.game_date='2031-12-08' and t.sport ilike '%swim%';
  r := r || jsonb_build_object('t','one Marlboro game per team','ok',n=2,'got',n);
  raise exception 'CHECKS %', r;
end $chk$;
