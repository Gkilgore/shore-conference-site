-- Speeds up staff Match checks without changing what they show (audit item DB-04). Both schools' platform switches are
-- already checked once per game in "own"; "candidates" checked the opponent's again for every game it might match.
-- The rest is the current production text. "create or replace" keeps the permissions. No rows change.
-- Undo: supabase/rollbacks/20261223220100_schedule_speed_match_checks.sql.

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
