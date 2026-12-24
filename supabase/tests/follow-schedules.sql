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

-- Games the two schools list on different dates. School years run July to June.
do $$
declare mine uuid := gen_random_uuid(); theirs uuid := gen_random_uuid(); d date := make_date(extract(year from now())::int + 2, 1, 10);
begin
  set local session_replication_role = replica;
  update public.schools set platform_access = true, follows_schedules = false where slug in ('marlboro','colts-neck');
  delete from public.games where school_id in ('marlboro','colts-neck');
  insert into public.teams(id,school_id,sport,gender,level,season) values(mine,'marlboro','Fencing','Girls','Varsity','Winter'),(theirs,'colts-neck','Fencing','Girls','Varsity','Winter');
  perform set_config('test.mine',mine::text,true), set_config('test.theirs',theirs::text,true), set_config('test.day',d::text,true);
end;
$$;
create function pg_temp.add_game(p_school text, p_days integer, p_side text, p_status text default 'Scheduled') returns void language sql as $$
  insert into public.games(school_id,team_id,game_date,opponent_school_id,home_away,location,status)
  values(p_school,current_setting(case p_school when 'marlboro' then 'test.mine' else 'test.theirs' end)::uuid,current_setting('test.day')::date+p_days,
    case p_school when 'marlboro' then 'colts-neck' else 'marlboro' end,p_side,'Gym',p_status);
$$;
create function pg_temp.expect(p_name text, p_mine integer[], p_theirs integer[]) returns void language plpgsql as $$
declare found integer[]; slug text; wanted integer[];
begin
  foreach slug in array array['marlboro','colts-neck'] loop
    wanted := case slug when 'marlboro' then p_mine else p_theirs end;
    perform set_config('request.jwt.claims',jsonb_build_object('sub',(select id from auth.users where email='follow-office@example.org'),'role','authenticated')::text,true);
    select coalesce(array_agg(g.game_date-current_setting('test.day')::date order by g.game_date),'{}') into found
      from public.games_on_other_dates(slug) o join public.games g on g.id=o.game_id;
    if found is distinct from wanted then raise exception '%: % got %, expected %', p_name, slug, found, wanted; end if;
  end loop;
end;
$$;
do $$
begin
  perform pg_temp.add_game('marlboro',0,'Home');
  perform pg_temp.expect('entered by one school', '{}', '{}');
  perform pg_temp.add_game('colts-neck',2,'Away');
  perform pg_temp.expect('different dates', '{0}', '{2}');
  -- The return game, entered by one school only, is not mistaken for it.
  perform pg_temp.add_game('marlboro',21,'Away');
  perform pg_temp.expect('return game not entered', '{0}', '{2}');
  -- A second home game only Marlboro has entered stays quiet, and one both agree on never counts.
  perform pg_temp.add_game('marlboro',40,'Home');
  perform pg_temp.expect('second home game', '{0}', '{2}');
  perform pg_temp.add_game('colts-neck',40,'Away');
  perform pg_temp.expect('agreed game', '{0}', '{2}');
  -- Next season's game is another game.
  delete from public.games where school_id='colts-neck';
  perform pg_temp.add_game('colts-neck',330,'Away');
  perform pg_temp.expect('next school year', '{}', '{}');
  delete from public.games where school_id='colts-neck';
  perform pg_temp.add_game('colts-neck',2,'Away','Canceled');
  perform pg_temp.expect('canceled', '{}', '{}');
  update public.games set status='Scheduled' where school_id='colts-neck';
  perform pg_temp.expect('scheduled again', '{0}', '{2}');
  update public.schools set follows_schedules=true where slug='colts-neck';
  perform pg_temp.expect('one school follows', '{}', '{}');
  update public.schools set follows_schedules=false where slug='colts-neck';
  -- An AD sees only their own school's.
  perform set_config('request.jwt.claims',jsonb_build_object('sub',(select id from auth.users where email='follow-ad@example.org'),'role','authenticated')::text,true);
  if (select count(*) from public.games_on_other_dates('marlboro')) <> 1 then raise exception 'The AD should see their own'; end if;
  if exists (select 1 from public.games_on_other_dates('colts-neck')) then raise exception 'An AD read another school'; end if;
  if has_function_privilege('anon','public.games_on_other_dates(text)','execute') then raise exception 'anon can call it'; end if;
end;
$$;
rollback;
