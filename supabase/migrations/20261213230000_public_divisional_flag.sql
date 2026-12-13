-- Public calendars: mark games posted from the conference's divisional schedule (Alexa, December 13, 2026).
-- js/calendar.js and the public-calendar function already show a Divisional tag when a game carries
-- divisional: true, but the public schedule never included it. This adds it to each such game in the games list;
-- every other game, and everything else the function returns, is unchanged. A game is divisional when a posted
-- conference assignment points at it (shore_private.is_divisional_game, from 20261212162940_divisional_games).
-- The public-calendar function reads this as service_role, which could not run that check, so it is granted here;
-- it only answers yes or no for a game id.
grant execute on function shore_private.is_divisional_game(uuid) to service_role;
create or replace function public.read_published_schedule(p_school text default null)
returns jsonb language sql stable set search_path = '' as $$
  select base || jsonb_build_object(
    'schools', (
      select coalesce(jsonb_agg(school || jsonb_build_object('on_platform', exists(
        select 1 from public.users u where u.role = 'ad' and u.school_id = school->>'slug'))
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
$$;
