-- Test who sees a sent schedule's progress and who may email its ADs, with fictional identities; roll back everything.
begin;
insert into auth.users(id,email,email_confirmed_at) values
 ('52000000-0000-4000-8000-000000000001','progress-office@qa.test',now()),
 ('52000000-0000-4000-8000-000000000002','progress-ad@qa.test',now()),
 ('52000000-0000-4000-8000-000000000003','progress-scheduler@qa.test',now());
insert into public.users(email,name,role,school_id) values ('progress-office@qa.test','QA office','conference_office',null),
 ('progress-ad@qa.test','QA AD','ad','marlboro'),('progress-off-ad@qa.test','QA AD','ad','manasquan');
set local request.jwt.claim.sub = '52000000-0000-4000-8000-000000000001';
insert into public.conference_schedulers(email) values ('progress-scheduler@qa.test');
update public.schools set platform_access = true, follows_schedules = false where slug = 'marlboro';
update public.schools set platform_access = false where slug in ('manasquan','colts-neck');
delete from public.users where school_id = 'colts-neck';

set local role authenticated;
do $$
declare draft jsonb; build uuid; sent jsonb; row jsonb; found jsonb; rejected boolean := false;
begin
  draft := public.save_schedule_build(null,null,'{"setup":{"roster":["marlboro","colts-neck","manasquan"],"dates":["2030-01-08","2030-01-10","2030-01-15"],"year":2029,"meetings":1,"gender":"Boys and Girls","level":"Varsity","season":"Winter","sport":"Swimming","division":"QA"},"games":[{"id":1,"date":"2030-01-08","home":"marlboro","away":"colts-neck"},{"id":2,"date":"2030-01-10","home":"colts-neck","away":"manasquan"},{"id":3,"date":"2030-01-15","home":"manasquan","away":"marlboro"}]}');
  build := (draft->>'id')::uuid;
  perform set_config('qa.build', build::text, true);
  begin perform public.schedule_email_recipients(build);
  exception when invalid_parameter_value then rejected := true; end;
  if not rejected then raise exception 'An unsent schedule could be emailed'; end if;
  perform public.send_schedule_build(build, 1);

  -- Boys and Girls matchups count once.
  select x into row from jsonb_array_elements(public.read_schedule_progress()) x where x->>'build_id' = build::text and x->>'school_id' = 'marlboro';
  if (row->>'games')::int <> 2 or (row->>'posted')::int <> 0 or not (row->>'waits')::boolean or (row->>'to_email')::int < 1
    or row->>'emailed_at' is not null then raise exception 'Wrong progress after sending: %', row; end if;
  select x into row from jsonb_array_elements(public.read_schedule_progress()) x where x->>'build_id' = build::text and x->>'school_id' = 'colts-neck';
  if (row->>'waits')::boolean or (row->>'has_ad')::boolean then raise exception 'A school with no AD is not waited on: %', row; end if;

  found := public.schedule_email_recipients(build);
  if found->'schedule'->>'division' <> 'QA' or not exists (select 1 from jsonb_array_elements(found->'recipients') r
      where r->>'email' = 'progress-ad@qa.test' and (r->>'on_platform')::boolean and (r->>'games')::int = 2)
    or not exists (select 1 from jsonb_array_elements(found->'recipients') r
      where r->>'email' = 'progress-off-ad@qa.test' and not (r->>'on_platform')::boolean) then raise exception 'Wrong recipients: %', found; end if;

  -- A recorded email is never offered again; made-up addresses and schools outside the schedule are ignored.
  if public.record_schedule_emails(build, '[{"school_id":"marlboro","email":"progress-ad@qa.test"},{"school_id":"marlboro","email":"stranger@qa.test"},{"school_id":"howell","email":"progress-ad@qa.test"}]') <> 1
    or public.record_schedule_emails(build, '[{"school_id":"marlboro","email":"progress-ad@qa.test"}]') <> 0 then raise exception 'Wrong emails recorded'; end if;
  if exists (select 1 from jsonb_array_elements(public.schedule_email_recipients(build)->'recipients') r where r->>'email' = 'progress-ad@qa.test') then raise exception 'Emailed twice'; end if;
  rejected := false;
  begin perform 1 from public.schedule_emails; exception when insufficient_privilege then rejected := true; end;
  if not rejected then raise exception 'The email record can be read directly'; end if;
end $$;

-- A matchup counts as posted only when both teams' games are.
reset role;
update public.schedule_assignments set posted_at = now() where build_id = current_setting('qa.build')::uuid and school_id = 'marlboro' and match_id = 1;
update public.schedule_assignments set posted_at = now() where build_id = current_setting('qa.build')::uuid and school_id = 'marlboro' and match_id = 3 and team_gender = 'Boys';
set local role authenticated;
do $$ begin
  if (select (x->>'posted')::int from jsonb_array_elements(public.read_schedule_progress()) x
    where x->>'build_id' = current_setting('qa.build') and x->>'school_id' = 'marlboro') <> 1 then raise exception 'Wrong posted count'; end if;
end $$;

-- An AD, and a scheduler who didn't make the schedule, see nothing and can email nobody.
do $$
declare who text; rejected boolean;
begin
  foreach who in array array['52000000-0000-4000-8000-000000000002','52000000-0000-4000-8000-000000000003'] loop
    perform set_config('request.jwt.claim.sub', who, true);
    if exists (select 1 from jsonb_array_elements(public.read_schedule_progress()) x where x->>'build_id' = current_setting('qa.build')) then raise exception 'Progress leaked to %', who; end if;
    rejected := false;
    begin perform public.schedule_email_recipients(current_setting('qa.build')::uuid); exception when insufficient_privilege then rejected := true; end;
    if not rejected then raise exception 'Addresses leaked to %', who; end if;
    rejected := false;
    begin perform public.record_schedule_emails(current_setting('qa.build')::uuid, '[]'); exception when insufficient_privilege then rejected := true; end;
    if not rejected then raise exception '% could record emails', who; end if;
  end loop;
end $$;
reset role;
do $$ begin
  if has_function_privilege('anon','public.read_schedule_progress()','execute') or has_function_privilege('anon','public.schedule_email_recipients(uuid)','execute')
    or has_function_privilege('anon','public.record_schedule_emails(uuid,jsonb)','execute') then raise exception 'anon can call it'; end if;
end $$;
rollback;
