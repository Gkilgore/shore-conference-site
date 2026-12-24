-- Test who may change "Follow other schools' schedules" and what it changes, with fictional identities; roll back everything.
begin;
do $$
declare actor uuid := gen_random_uuid(); office uuid := gen_random_uuid();
begin
  if exists (select 1 from public.schools where follows_schedules) then raise notice 'Some schools already follow'; end if;
  insert into auth.users(id,email,email_confirmed_at) values(actor,'follow-ad@example.org',now()),(office,'follow-office@example.org',now());
  insert into public.users(email,name,role,school_id) values('follow-ad@example.org','Follow AD','ad','marlboro'),
    ('follow-office@example.org','Follow office','conference_office',null);
  update public.schools set platform_access = true, follows_schedules = false where slug = 'marlboro';
  perform set_config('test.office', office::text, true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',actor,'role','authenticated')::text,true);
end;
$$;
set local role authenticated;
do $$
declare rejected boolean := false;
begin
  if not public.set_follows_schedules('marlboro', true) then raise exception 'The AD could not turn it on'; end if;
  if not (select follows_schedules from public.schools where slug='marlboro') then raise exception 'Not saved'; end if;
  begin perform public.set_follows_schedules('colts-neck', true);
  exception when insufficient_privilege then rejected := true; end;
  if not rejected then raise exception 'An AD changed another school'; end if;
  rejected := false;
  begin update public.schools set follows_schedules = false where slug='marlboro';
  exception when insufficient_privilege then rejected := true; end;
  if not rejected then raise exception 'The column was changed directly'; end if;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('test.office'),'role','authenticated')::text,true);
  if public.set_follows_schedules('colts-neck', true) is distinct from true then raise exception 'The office could not turn it on'; end if;
end;
$$;
reset role;
do $$
begin
  if not shore_private.school_on_platform('marlboro') then raise exception 'Following must not take the tools away'; end if;
  if shore_private.school_runs_schedule('marlboro') then raise exception 'A following school does not run its schedule'; end if;
  if has_function_privilege('anon','public.set_follows_schedules(text,boolean)','execute') then raise exception 'anon can call it'; end if;
  update public.schools set platform_access = false where slug='marlboro';
end;
$$;
select set_config('request.jwt.claims',jsonb_build_object('sub',(select id from auth.users where email='follow-ad@example.org'),'role','authenticated')::text,true);
set local role authenticated;
do $$
declare rejected boolean := false;
begin
  begin perform public.set_follows_schedules('marlboro', false);
  exception when insufficient_privilege then rejected := true; end;
  if not rejected then raise exception 'An AD without full access changed the setting'; end if;
end;
$$;
reset role;

-- A sent conference game waits as an assignment until the school that runs its schedule posts it.
do $$
declare build uuid := gen_random_uuid(); mine uuid := gen_random_uuid(); theirs uuid := gen_random_uuid();
  team uuid := gen_random_uuid(); function_count integer;
begin
  set local session_replication_role = replica;
  insert into public.users(email,name,role,school_id) values('follow-other@example.org','Other AD','ad','colts-neck');
  update public.schools set platform_access = true, follows_schedules = false where slug in ('marlboro','colts-neck');
  insert into public.schedule_builds(id,state,document,sent_at) values(build,'sent',
    '{"setup":{"sport":"Soccer","gender":"Girls","level":"Varsity","season":"Fall"},"games":[{"id":1,"date":"2031-09-10","home":"marlboro","away":"colts-neck"}]}',now());
  select count(*) into function_count from jsonb_array_elements(shore_private.read_schedule_builder_defaults()) d where d->>'id' = 'builder-'||build||'-1';
  if function_count <> 0 then raise exception 'Two schools running their schedules need no default'; end if;
  update public.schools set follows_schedules = true where slug = 'marlboro';
  insert into public.schedule_assignments(build_id,match_id,school_id,document,game_id,team_gender) values
    (build,1,'marlboro','{}',mine,'Girls'),(build,1,'colts-neck','{}',theirs,'Girls');
  insert into public.published_games select (jsonb_populate_record(null::public.published_games,
    jsonb_build_object('id',mine,'school_id','marlboro','payload',jsonb_build_object('id',mine,'school_id','marlboro','team_id',team),'revision',1,'updated_at',now(),'published_at',now(),'team_id',team,'season_year',2031))).*;
  select count(*) into function_count from jsonb_array_elements(shore_private.read_schedule_builder_defaults()) d where d->>'id' = 'builder-'||build||'-1';
  if function_count <> 1 then raise exception 'The following school''s posting took the assignment away'; end if;
  insert into public.published_games select (jsonb_populate_record(null::public.published_games,
    jsonb_build_object('id',theirs,'school_id','colts-neck','payload',jsonb_build_object('id',theirs,'school_id','colts-neck','team_id',team),'revision',1,'updated_at',now(),'published_at',now(),'team_id',team,'season_year',2031))).*;
  select count(*) into function_count from jsonb_array_elements(shore_private.read_schedule_builder_defaults()) d where d->>'id' = 'builder-'||build||'-1';
  if function_count <> 0 then raise exception 'The other school''s posting should replace the assignment'; end if;
end;
$$;
rollback;
