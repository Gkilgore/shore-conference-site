-- Test project only: the schedule speed updates return exactly what the earlier functions returned, read the schedule
-- once per request, and keep their permissions. Compares with copies of the earlier functions, for the conference and
-- every school, including schools switched off the platform. Everything rolls back.
-- Run after 20261223220000_schedule_speed_public_read.sql and 20261223220100_schedule_speed_match_checks.sql.
begin;

-- The earlier functions, under test names. They call each other, so the old path runs from top to bottom.
CREATE OR REPLACE FUNCTION shore_private.speed_test_without_moves(p_school text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select base || jsonb_build_object(
    'tournament_games',(select coalesce(jsonb_agg(shore_private.tournament_game(t.published,m,t.id)||
      jsonb_build_object('revision',(m->>'revision')::bigint+coalesce(b.revision,0),'updated_at',greatest((m->>'updated_at')::timestamptz,b.updated_at),
        'transportation',case when p_school is not null and b.tournament_id is not null then
          jsonb_build_object('bus_departure',b.bus_departure,'pickup_location',b.pickup_location,'return_time',b.return_time) else null end)
      order by t.id,m->>'id'),'[]'::jsonb)
      from public.tournaments t cross join lateral jsonb_array_elements(t.published->'matches') m
      left join public.tournament_transportation b on b.tournament_id=t.id and b.match_id=m->>'id' and b.school_id=p_school
      where p_school is null or exists(select 1 from jsonb_array_elements(t.published->'participants') p
        where p->>'id' in (m->>'resolved_a',m->>'resolved_b') and p->>'school_id'=p_school)),
    'tournaments',(select coalesce(jsonb_agg(jsonb_build_object('id',t.id,'document',t.published) order by t.id),'[]'::jsonb)
      from public.tournaments t where t.published is not null and (p_school is null or exists(
        select 1 from jsonb_array_elements(t.published->'matches') m join jsonb_array_elements(t.published->'participants') p
        on p->>'id' in (m->>'resolved_a',m->>'resolved_b') where p->>'school_id'=p_school))),
    'updates',(select coalesce(jsonb_agg(entry order by entry->>'occurred_at' desc,entry->>'id' desc),'[]'::jsonb) from (
      select entry from (
        select value entry from jsonb_array_elements(base->'updates')
        union all
        select jsonb_build_object('id','tournament-'||u.id::text,'game_id',coalesce(u.after_game,u.before_game)->>'id',
          'kind',case when not coalesce(p_school in (u.after_game->'a'->>'school_id',u.after_game->'b'->>'school_id'),false) then 'game_removed'
            when not coalesce(p_school in (u.before_game->'a'->>'school_id',u.before_game->'b'->>'school_id'),false) then 'game_added'
            when u.after_game->>'status'='Canceled' then 'game_canceled' when u.after_game->>'status'='Postponed' then 'game_postponed' else 'game_changed' end,
          'occurred_at',u.occurred_at,'season',coalesce(u.after_game,u.before_game)->'teams'->>'season',
          'season_year',coalesce(u.after_game,u.before_game)->'season_year','sport',coalesce(u.after_game,u.before_game)->'teams'->>'sport',
          'gender',coalesce(u.after_game,u.before_game)->'teams'->>'gender','level',coalesce(u.after_game,u.before_game)->'teams'->>'level',
          'before',shore_private.tournament_summary(u.before_game,p_school),'after',shore_private.tournament_summary(u.after_game,p_school))
        from public.tournament_updates u join public.tournaments t on t.id=u.tournament_id
        where p_school is not null and t.published is not null and p_school in
          (u.before_game->'a'->>'school_id',u.before_game->'b'->>'school_id',u.after_game->'a'->>'school_id',u.after_game->'b'->>'school_id')
      ) entries order by entry->>'occurred_at' desc,entry->>'id' desc limit 20
    ) recent)
  ) from (select shore_private.read_school_published_schedule(p_school) base) regular;
$function$

;
CREATE OR REPLACE FUNCTION shore_private.speed_test_without_platform(p_school text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select shore_private.speed_test_without_moves(p_school)
    || jsonb_build_object('moves', shore_private.published_game_moves(p_school));
$function$

;
CREATE OR REPLACE FUNCTION shore_private.speed_test_schedule(p_school text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select base || jsonb_build_object(
    'schools', (
      select coalesce(jsonb_agg(school || jsonb_build_object('on_platform', shore_private.school_on_platform(school->>'slug'))
        order by school->>'slug'), '[]'::jsonb)
      from jsonb_array_elements(base->'schools') school),
    'games', (
      select coalesce(jsonb_agg(case
          when game->>'id' ~ '^[0-9a-f-]{36}$' and shore_private.is_divisional_game((game->>'id')::uuid)
            then game || '{"divisional": true}'::jsonb
          else game end
        order by position), '[]'::jsonb)
      from jsonb_array_elements(coalesce(base->'games', '[]'::jsonb)) with ordinality as games(game, position)))
  from (select shore_private.speed_test_without_platform(p_school) base) schedule;
$function$

;
CREATE OR REPLACE FUNCTION shore_private.speed_test_link_status(school text)
 RETURNS TABLE(game_id uuid, linked boolean, reason text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with caller as (
    select 1 from public.users u
    where u.email = shore_private.verified_staff_email()
      and (u.role in ('site_admin', 'conference_office') or (u.role = 'ad' and u.school_id = school))
  ),
  own as (
    select g.id, g.game_date, g.start_time, g.location, g.home_away, g.status, g.game_type,
      coalesce(g.opponent_school_id, g.opponent_directory_slug) as opponent_school_id,
      t.sport, t.gender, t.level, opponent.name as opponent,
      own_school.is_conference_member as own_is_member,
      opponent.is_conference_member as opponent_is_member
    from public.games g
    join public.teams t on t.id = g.team_id
    join public.schools own_school on own_school.slug = g.school_id
    join public.schools opponent on opponent.slug = coalesce(g.opponent_school_id, g.opponent_directory_slug)
    where g.school_id = school and exists (select 1 from caller)
      and shore_private.school_on_platform(own_school.slug)
      and shore_private.school_on_platform(opponent.slug)
  ),
  candidates as (
    select o.id,
      coalesce(c.start_time = o.start_time, false)::int + (c.location = o.location)::int
        + (c.home_away <> o.home_away)::int as same_fields,
      coalesce(c.start_time = o.start_time, false) as same_time,
      c.location = o.location as same_location,
      c.home_away <> o.home_away as mirrored,
      c.game_type = o.game_type as same_type
    from own o
    join public.games c on c.school_id = o.opponent_school_id
      and (coalesce(c.opponent_school_id, c.opponent_directory_slug) = school
        -- A multi-team event the other school entered with this school as one of its extra teams.
        or exists (select 1 from public.game_opponents x where x.game_id = c.id
          and coalesce(x.opponent_school_id, x.opponent_directory_slug) = school))
      and c.game_date = o.game_date and c.status = 'Scheduled'
      and shore_private.school_on_platform(c.school_id)
    join public.teams ct on ct.id = c.team_id
      and ct.sport = o.sport and ct.gender = o.gender and ct.level = o.level
  ),
  best as (
    select distinct on (id) * from candidates order by id, same_fields desc
  )
  select o.id,
    o.status = 'Scheduled' and coalesce(b.same_fields = 3 and b.same_type, false),
    case
      when o.status <> 'Scheduled' then 'This game is ' || lower(o.status)
      when b.id is null then o.opponent || ' has no matching game on this date'
      when b.same_fields = 3 and b.same_type and o.own_is_member and o.opponent_is_member then 'On the conference calendar'
      when b.same_fields = 3 and b.same_type then 'Both schools entered the same game'
      else concat_ws(', ',
        case when not b.same_time then 'Time' end,
        case when not b.same_location then 'Location' end,
        case when not b.mirrored then 'Home/away' end,
        case when not b.same_type then 'Game or scrimmage' end) || ' doesn''t match'
    end
  from own o left join best b on b.id = o.id;
$function$

;

do $$
declare plan text; line text; target regprocedure; calls integer;
begin
  -- One read per request: the inner read appears once in each function's plan. The earlier text ran it 3 x 2 times.
  foreach target in array array['public.read_published_schedule(text)', 'shore_private.read_schedule_without_moves(text)']::regprocedure[] loop
    plan := '';
    for line in execute 'explain (verbose, costs off) ' ||
      replace((select prosrc from pg_proc where oid = target), 'p_school', 'null::text') loop
      plan := plan || line || chr(10);
    end loop;
    calls := (select count(*) from regexp_matches(plan, 'read_(schedule_without_platform|school_published_schedule)\(', 'g'));
    if calls <> 1 then raise exception '% runs its inner read % times', target, calls; end if;
  end loop;
  if to_regclass('public.schedule_assignments_game_id_idx') is null then raise exception 'The assignment game index is missing'; end if;
  -- The permissions are the ones each function had before.
  if has_function_privilege('anon', 'public.read_published_schedule(text)', 'execute')
    or has_function_privilege('authenticated', 'public.read_published_schedule(text)', 'execute')
    or not has_function_privilege('service_role', 'public.read_published_schedule(text)', 'execute')
    or has_function_privilege('anon', 'shore_private.read_schedule_without_moves(text)', 'execute')
    or has_function_privilege('authenticated', 'shore_private.read_schedule_without_moves(text)', 'execute')
    or not has_function_privilege('service_role', 'shore_private.read_schedule_without_moves(text)', 'execute')
    or has_function_privilege('anon', 'public.game_link_status(text)', 'execute')
    or not has_function_privilege('authenticated', 'public.game_link_status(text)', 'execute')
  then raise exception 'A schedule function''s permissions changed'; end if;
  if (select prosrc from pg_proc where oid = 'public.game_link_status(text)'::regprocedure) like '%school_on_platform(c.school_id)%' then
    raise exception 'Match checks still looks up the platform switch once per candidate game'; end if;
end;
$$;

-- Same public schedule, byte for byte.
do $$
declare school text;
begin
  for school in select null union all select slug from public.schools loop
    if public.read_published_schedule(school)::text is distinct from shore_private.speed_test_schedule(school)::text then
      raise exception 'The public schedule changed for %', coalesce(school, 'the conference'); end if;
  end loop;
end;
$$;

-- Same Match checks, as a site admin, an AD and a stranger. Then again with one school switched off the platform.
do $$
declare admin uuid := gen_random_uuid(); ad uuid := gen_random_uuid(); stranger uuid := gen_random_uuid();
  viewer uuid; pass integer; school text; busiest text; opponent text;
  before jsonb; after jsonb; rows_seen integer := 0;
begin
  select g.school_id into busiest from public.games g group by 1 order by count(*) desc, 1 limit 1;
  select g.opponent_school_id into opponent from public.games g
    where g.school_id = busiest and g.opponent_school_id is not null group by 1 order by count(*) desc, 1 limit 1;
  insert into auth.users(id, email, email_confirmed_at) values (admin, 'speed-test-admin@example.org', now()),
    (ad, 'speed-test-ad@example.org', now()), (stranger, 'speed-test-stranger@example.org', now());
  insert into public.users(email, name, role, school_id) values ('speed-test-admin@example.org', 'Speed test admin', 'site_admin', null),
    ('speed-test-ad@example.org', 'Speed test AD', 'ad', busiest);
  for pass in 1..2 loop
    if pass = 2 then
      update public.schools set platform_access = false where slug = opponent;
    end if;
    foreach viewer in array array[admin, ad, stranger] loop
      perform set_config('request.jwt.claims', jsonb_build_object('sub', viewer, 'role', 'authenticated')::text, true);
      -- Everyone checks the busiest school. The admin also checks the switched-off opponent and every eighth school.
      for school in select slug from (select slug, row_number() over (order by slug) as n from public.schools) s
        where slug = busiest or viewer = admin and (slug = opponent or n % 8 = 0) loop
        select coalesce(jsonb_agg(to_jsonb(r) order by r.game_id), '[]') into after from public.game_link_status(school) r;
        select coalesce(jsonb_agg(to_jsonb(r) order by r.game_id), '[]') into before from shore_private.speed_test_link_status(school) r;
        if after is distinct from before then raise exception 'Match checks changed for %', school; end if;
        rows_seen := rows_seen + jsonb_array_length(after);
      end loop;
    end loop;
  end loop;
  if rows_seen = 0 then raise exception 'No games to compare: load sample games first'; end if;
end;
$$;

select 'schedule speed: same results, one read per request' as result;
rollback;
