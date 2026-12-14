-- Using the platform: a per-school switch in Staff access (Alexa, December 14, 2026).
--
-- Every AD has a login, because the conference's divisional schedules are handed out here. A school's switch says
-- whether it also uses the rest of the platform:
--   On  - everything works as before: the AD keeps the school's calendar, finishes and posts conference games,
--         transportation, reports, venues, saved schools and school settings.
--   Off - the AD still signs in and sees the school's divisional schedules (read_conference_schedule), and can ask
--         for full access (request_platform_access). Every change the AD could make is refused by the database, and
--         the conference treats the school as not on the platform, exactly as it treats a school with no AD today.
-- Only the conference office and site admins flip the switch (set_platform_access). Turning a school on needs an AD
-- account; removing a school's last AD makes it count as off again, as before.
--
-- Until now "on the platform" meant "has an AD account". The switch starts on for exactly those schools, so nothing
-- changes on the live site when this is applied.
--
-- Rollback: recreate the nine replaced functions from their definitions just before this migration
-- (can_manage_schedule, can_publish_school, can_manage_social, builder_access, save_custom_opponent,
-- tournament_transport, read_published_schedule, read_schedule_builder_defaults, game_link_status), then drop
-- read_platform_access, request_platform_access, set_platform_access, read_conference_schedule,
-- can_manage_platform_access, school_on_platform, the platform_access_requests table and schools.platform_access.
-- Every replaced function's earlier text is in this folder's earlier migrations; no other data is touched.
-- Rehearsed on a local copy built from every migration: an Off AD is refused every change and can still read the
-- conference schedule and ask for access; an On AD is unchanged; the public schedule and defaults follow the switch.

alter table public.schools add column platform_access boolean not null default false;
update public.schools s set platform_access = true
where exists (select 1 from public.users u where u.role = 'ad' and u.school_id = s.slug);

-- On the platform: the switch is on and the school has an AD to use it.
create function shore_private.school_on_platform(p_school text)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select s.platform_access from public.schools s where s.slug = p_school), false)
    and exists (select 1 from public.users u where u.role = 'ad' and u.school_id = p_school);
$$;
revoke all on function shore_private.school_on_platform(text) from public;
grant execute on function shore_private.school_on_platform(text) to anon, authenticated, service_role;

-- Requests from an Off school's AD for full access. One open request per school; the office's answer closes it.
create table public.platform_access_requests (
  id bigint generated always as identity primary key,
  school_id text not null references public.schools(slug) on delete cascade,
  requested_by text not null,
  requested_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by text,
  outcome text check (outcome in ('approved', 'declined')),
  check ((resolved_at is null) = (outcome is null))
);
create unique index platform_access_requests_open on public.platform_access_requests (school_id) where resolved_at is null;
alter table public.platform_access_requests enable row level security;
revoke all on public.platform_access_requests from anon, authenticated;

-- The nine functions below are the current definitions with one change each: an AD's own-school permission also
-- needs the school to be on the platform, or "has an AD account" becomes school_on_platform().
CREATE OR REPLACE FUNCTION shore_private.can_manage_schedule(school text, include_office boolean DEFAULT false)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select exists (
    select 1 from public.users
    where role = 'site_admin' or (role = 'ad' and school_id = school and shore_private.school_on_platform(school))
      or (include_office and role = 'conference_office')
  );
$function$;

CREATE OR REPLACE FUNCTION shore_private.can_publish_school(p_school text)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select exists(select 1 from public.users u
    where u.email=shore_private.verified_staff_email()
      and (u.role='site_admin' or (u.role='ad' and u.school_id=p_school and shore_private.school_on_platform(p_school))));
$function$;

CREATE OR REPLACE FUNCTION shore_private.can_manage_social(school text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
    select 1 from public.users u
    where u.email = shore_private.verified_staff_email()
      and (u.role in ('conference_office', 'site_admin') or (u.role = 'ad' and u.school_id = school and shore_private.school_on_platform(school))));
$function$;

CREATE OR REPLACE FUNCTION shore_private.builder_access(p_school text DEFAULT NULL::text, p_office boolean DEFAULT false)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists(select 1 from public.users u where u.email = shore_private.verified_staff_email()
    and (u.role = 'site_admin' or (p_office and u.role = 'conference_office')
      or (not p_office and u.role = 'ad' and u.school_id = p_school and shore_private.school_on_platform(p_school))));
$function$;

CREATE OR REPLACE FUNCTION public.save_custom_opponent(p_school text, p_name text, p_address text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare normalized_name text := regexp_replace(btrim(coalesce(p_name,'')), '[[:space:]]+', ' ', 'g');
  normalized_address text := nullif(btrim(p_address),'');
  conference_alias text := case lower(normalized_name)
    when 'middletown high school north' then 'middletown-north'
    when 'middletown high school south' then 'middletown-south'
    when 'ocean academy charter school' then 'ocean-academy'
    when 'st. rose high school' then 'saint-rose'
    when 'toms river high school east' then 'toms-river-east'
    when 'toms river high school north' then 'toms-river-north'
    when 'toms river high school south' then 'toms-river-south'
    when 'wall high school' then 'wall-township'
  end;
  found public.opponent_directory; new_slug text; inserted boolean := false;
begin
  if not exists (select 1 from public.users u where u.email = shore_private.verified_staff_email()
    and (u.role = 'site_admin' or (u.role = 'ad' and u.school_id = p_school and shore_private.school_on_platform(p_school)))) then
    raise exception 'This account cannot edit that school.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.schools s where s.slug = p_school)
    or char_length(normalized_name) not between 1 and 100
    or char_length(coalesce(normalized_address,'')) > 300 then
    raise exception 'Enter a school name of up to 100 characters and an address of up to 300 characters.'
      using errcode = '22023';
  end if;
  if exists (select 1 from public.schools s where s.slug = p_school
    and (lower(s.name) = lower(regexp_replace(normalized_name, ' (high school|school)$', '', 'i'))
      or s.slug = conference_alias)) then
    raise exception 'Your school cannot be its own opponent.' using errcode = '22023';
  end if;
  -- One lock per name across all schools, so two ADs saving the same school at once get one entry.
  perform pg_advisory_xact_lock(hashtextextended('opponent:' || lower(normalized_name),0));
  select * into found from public.opponent_directory d
    where lower(d.name) = lower(normalized_name)
      or (d.source = 'conference' and
        (lower(d.name) = lower(regexp_replace(normalized_name, ' (high school|school)$', '', 'i'))
          or d.slug = conference_alias))
    order by case d.source when 'conference' then 0 when 'njsiaa' then 1 else 2 end, d.hidden_at nulls first, d.slug
    limit 1;
  -- A merged duplicate points to the entry it was merged into; a removed entry is listed again.
  if found.merged_into is not null then
    select * into found from public.opponent_directory where slug = found.merged_into;
  elsif found.hidden_at is not null then
    update public.opponent_directory set hidden_at = null, updated_at = statement_timestamp()
      where slug = found.slug returning * into found;
  end if;
  if found.slug is null then
    new_slug := left(trim(both '-' from regexp_replace(lower(normalized_name), '[^a-z0-9]+', '-', 'g')), 54)
      || '-' || substr(md5(p_school || ':' || lower(normalized_name)),1,12);
    insert into public.opponent_directory(slug,name,address,source,added_by_school)
      values(new_slug,normalized_name,normalized_address,'custom',p_school);
    select * into found from public.opponent_directory where slug = new_slug;
    inserted := true;
  end if;
  return jsonb_build_object('slug',found.slug,'name',found.name,'address',found.address,
    'source',found.source,'added_by_school',found.added_by_school,'added',inserted);
end;
$function$;

CREATE OR REPLACE FUNCTION shore_private.tournament_transport(p_tournament uuid, p_match text, p_school text, p_expected_revision bigint, p_transport jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare actor public.users; t public.tournaments; row public.tournament_transportation; payload jsonb;
begin
  perform pg_advisory_xact_lock(hashtextextended('shore.tournaments',0));
  actor:=shore_private.tournament_actor();
  if actor.role is null or not(actor.role='site_admin' or (actor.role='ad' and actor.school_id=p_school and shore_private.school_on_platform(p_school))) then raise exception 'This account cannot manage that school transportation.' using errcode='42501'; end if;
  select * into t from public.tournaments where id=p_tournament for share;
  if not exists(select 1 from jsonb_array_elements(t.published->'matches') m join jsonb_array_elements(t.published->'participants') p
    on p->>'id' in (m->>'resolved_a',m->>'resolved_b') where m->>'id'=p_match and p->>'school_id'=p_school) then
    raise exception 'This school is not a confirmed participant in that published match.' using errcode='42501';
  end if;
  if (nullif(p_transport->>'bus_departure','') is not null and p_transport->>'bus_departure' !~ '^([01][0-9]|2[0-3]):[0-5][0-9](:00)?$')
    or (nullif(p_transport->>'return_time','') is not null and p_transport->>'return_time' !~ '^([01][0-9]|2[0-3]):[0-5][0-9](:00)?$')
    or coalesce(char_length(p_transport->>'pickup_location'),0)>200 or coalesce(char_length(p_transport->>'notes'),0)>2000 then
    raise exception 'Check bus times and text lengths.' using errcode='22023';
  end if;
  select * into row from public.tournament_transportation where tournament_id=p_tournament and match_id=p_match and school_id=p_school for update;
  if (row.tournament_id is null and p_expected_revision is distinct from 0::bigint) or (row.tournament_id is not null and row.revision is distinct from p_expected_revision) then
    raise exception 'Transportation changed. Reload before saving.' using errcode='40001';
  end if;
  insert into public.tournament_transportation(tournament_id,match_id,school_id,bus_departure,pickup_location,return_time,notes,bus_confirmed)
    values(p_tournament,p_match,p_school,nullif(p_transport->>'bus_departure','')::time,nullif(btrim(p_transport->>'pickup_location'),''),
      nullif(p_transport->>'return_time','')::time,nullif(p_transport->>'notes',''),coalesce((p_transport->>'bus_confirmed')::boolean,false))
    on conflict(tournament_id,match_id,school_id) do update set bus_departure=excluded.bus_departure,pickup_location=excluded.pickup_location,
      return_time=excluded.return_time,notes=excluded.notes,bus_confirmed=excluded.bus_confirmed,revision=public.tournament_transportation.revision+1,updated_at=statement_timestamp()
    returning * into row;
  return to_jsonb(row);
end;
$function$;

CREATE OR REPLACE FUNCTION public.read_published_schedule(p_school text DEFAULT NULL::text)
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
  from (select shore_private.read_schedule_without_platform(p_school) base) schedule;
$function$;

CREATE OR REPLACE FUNCTION shore_private.read_schedule_builder_defaults()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce(jsonb_agg(jsonb_build_object('id','builder-'||b.id::text||'-'||m.id::text,
    'home',m.home,'away',m.away,'date',m.date,'sport',b.document->'setup'->>'sport',
    'gender',b.document->'setup'->>'gender','level',b.document->'setup'->>'level',
    'season',b.document->'setup'->>'season','revision',b.revision,'updated_at',b.sent_at)), '[]'::jsonb)
  from public.schedule_builds b cross join lateral jsonb_to_recordset(b.document->'games') as m(id integer,date text,home text,away text)
  where b.state='sent'
    and (not shore_private.school_on_platform(m.home)
      or not shore_private.school_on_platform(m.away))
    and not exists(select 1 from public.schedule_assignments a join public.published_games p on p.id=a.game_id
      where a.build_id=b.id and a.match_id=m.id);
$function$;

CREATE OR REPLACE FUNCTION public.game_link_status(school text)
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
$function$;

-- Who may flip the switch: the conference office and site admins.
create function shore_private.can_manage_platform_access()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.users u
    where u.email = shore_private.verified_staff_email() and u.role in ('conference_office', 'site_admin'));
$$;
revoke all on function shore_private.can_manage_platform_access() from public;

-- The office sees every school's switch and open requests; an AD sees their own school's.
create function public.read_platform_access(p_school text default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_email text := shore_private.verified_staff_email();
begin
  if shore_private.can_manage_platform_access() then
    return jsonb_build_object('manager', true, 'schools', coalesce((select jsonb_agg(jsonb_build_object(
        'slug', s.slug, 'name', s.name, 'platform_access', s.platform_access,
        'has_ad', exists (select 1 from public.users u where u.role = 'ad' and u.school_id = s.slug),
        'request', (select jsonb_build_object('requested_by', r.requested_by, 'requested_at', r.requested_at)
          from public.platform_access_requests r where r.school_id = s.slug and r.resolved_at is null))
        order by s.name)
      from public.schools s
      where s.is_conference_member or exists (select 1 from public.users u where u.role = 'ad' and u.school_id = s.slug)),
      '[]'::jsonb));
  end if;
  if p_school is null or not exists (select 1 from public.users u
      where u.email = v_email and u.role = 'ad' and u.school_id = p_school) then
    raise exception 'This account cannot see that school.' using errcode = '42501';
  end if;
  return jsonb_build_object('manager', false, 'school', p_school,
    'platform_access', shore_private.school_on_platform(p_school),
    'request', (select jsonb_build_object('requested_by', r.requested_by, 'requested_at', r.requested_at)
      from public.platform_access_requests r where r.school_id = p_school and r.resolved_at is null));
end;
$$;

-- An Off school's AD asks for full access. Asking twice keeps the first request.
create function public.request_platform_access(p_school text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_email text := shore_private.verified_staff_email();
begin
  if p_school is null or not exists (select 1 from public.users u
      where u.email = v_email and u.role = 'ad' and u.school_id = p_school) then
    raise exception 'Only the school''s AD can ask for full access.' using errcode = '42501';
  end if;
  if shore_private.school_on_platform(p_school) then
    raise exception 'Your school already has full access.' using errcode = '22023';
  end if;
  insert into public.platform_access_requests (school_id, requested_by)
  select p_school, v_email
  where not exists (select 1 from public.platform_access_requests r where r.school_id = p_school and r.resolved_at is null);
  return public.read_platform_access(p_school);
end;
$$;

-- The office turns a school on or off. Turning it on needs an AD account. Any open request is answered by it.
create function public.set_platform_access(p_school text, p_on boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_email text := shore_private.verified_staff_email();
begin
  if not shore_private.can_manage_platform_access() then
    raise exception 'Only the conference office can change platform access.' using errcode = '42501';
  end if;
  if p_on is null or not exists (select 1 from public.schools s where s.slug = p_school) then
    raise exception 'Choose a school and On or Off.' using errcode = '22023';
  end if;
  if p_on and not exists (select 1 from public.users u where u.role = 'ad' and u.school_id = p_school) then
    raise exception 'Add this school''s AD in Staff access first, then turn on full access.' using errcode = '22023';
  end if;
  update public.schools set platform_access = p_on where slug = p_school;
  update public.platform_access_requests set resolved_at = now(), resolved_by = v_email,
    outcome = case when p_on then 'approved' else 'declined' end
  where school_id = p_school and resolved_at is null;
  return public.read_platform_access();
end;
$$;

-- A school's divisional games from the conference, for its AD whether or not the school is on the platform (an Off
-- school's AD can't read the assignments table itself). Read-only.
create function public.read_conference_schedule(p_school text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_email text := shore_private.verified_staff_email();
begin
  if p_school is null or not (shore_private.can_manage_platform_access() or exists (select 1 from public.users u
      where u.email = v_email and u.role = 'ad' and u.school_id = p_school)) then
    raise exception 'This account cannot see that school''s conference schedule.' using errcode = '42501';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'team_gender', a.team_gender,
      'posted', a.posted_at is not null, 'document', a.document,
      'division', b.document->'setup'->>'division')
      order by a.document->>'game_date', a.document->>'start_time', a.id)
    from public.schedule_assignments a join public.schedule_builds b on b.id = a.build_id
    where a.school_id = p_school), '[]'::jsonb);
end;
$$;

revoke all on function public.read_platform_access(text) from public, anon;
revoke all on function public.request_platform_access(text) from public, anon;
revoke all on function public.set_platform_access(text, boolean) from public, anon;
revoke all on function public.read_conference_schedule(text) from public, anon;
grant execute on function public.read_platform_access(text) to authenticated;
grant execute on function public.request_platform_access(text) to authenticated;
grant execute on function public.set_platform_access(text, boolean) to authenticated;
grant execute on function public.read_conference_schedule(text) to authenticated;
