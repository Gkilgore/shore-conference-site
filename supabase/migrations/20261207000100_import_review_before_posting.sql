-- Not applied yet. Review, then apply to ShoreConfNJSite (jrtcyihpdrcnhxgproyw) with the Supabase MCP tool and rename
-- this file to the version it records (docs/supabase-agent-workflow.md).
--
-- Imported schedules wait for review (Alexa, December 7). save_staff_game reads an optional "post" key: when it is
-- false, the game is saved but not posted, and the AD reviews and posts the team's schedule from My Teams
-- (publish_schedule_changes, unchanged). When "post" is missing or true, the save posts exactly as it has since
-- 20261113005231_post_on_save.sql, so single games added or changed on a posted team still go live at once.
--
-- Only the posting line changes; the rest of the function is copied unchanged from
-- 20261116010502_opponent_directory.sql, its latest definition. Rollback: rerun that file's save_staff_game.
-- Verify: an import of one game with "post": false leaves no published_games row for it and shows it under
-- review_schedule_publication; the same save without "post" creates the published row.

create or replace function public.save_staff_game(input jsonb)
returns uuid language plpgsql set search_path = '' as $$
declare
  school text := input ->> 'school_id';
  target_game uuid := (input ->> 'id')::uuid;
  saved_game uuid;
  selected_team uuid;
  game public.games;
begin
  if not shore_private.can_manage_schedule(school) then
    raise exception 'This account cannot edit that school.' using errcode = '42501';
  end if;
  perform set_config('shore.import_batch', coalesce(input ->> 'import_batch', ''), true);

  insert into public.teams (school_id, sport, gender, level, season)
  values (school, btrim(input ->> 'sport'), input ->> 'gender', input ->> 'level', input ->> 'season')
  on conflict (school_id, sport, gender, level, season) do nothing
  returning id into selected_team;

  if selected_team is null then
    select id into selected_team from public.teams
    where school_id = school and sport = btrim(input ->> 'sport')
      and gender = input ->> 'gender' and level = input ->> 'level' and season = input ->> 'season';
  end if;

  game := jsonb_populate_record(null::public.games, input - 'id' - 'team_id');
  if game.opponent_directory_slug is not null
    and game.opponent_school_id is not null
    and game.opponent_directory_slug <> game.opponent_school_id then
    raise exception 'The selected opponent does not match its directory entry.' using errcode = '22023';
  end if;
  if target_game is null then
    insert into public.games (school_id, team_id, game_date, start_time, opponent_school_id,
      opponent_directory_slug, opponent_name, home_away, location, status, notes)
    values (school, selected_team, game.game_date, game.start_time, game.opponent_school_id,
      game.opponent_directory_slug, game.opponent_name, game.home_away, btrim(game.location), game.status, game.notes)
    returning id into saved_game;
  else
    update public.games g set team_id = selected_team, game_date = game.game_date,
      start_time = game.start_time, opponent_school_id = game.opponent_school_id,
      opponent_directory_slug = game.opponent_directory_slug, opponent_name = game.opponent_name,
      home_away = game.home_away, location = btrim(game.location),
      status = game.status, notes = game.notes, revision = g.revision + 1
    where g.id = target_game and g.school_id = school and g.revision = game.revision
    returning g.id into saved_game;
    if saved_game is null then
      raise exception 'The game changed or is no longer accessible. Reload the schedule and try again.' using errcode = '40001';
    end if;
  end if;

  insert into public.transportation
    (game_id, bus_departure, pickup_location, return_time, early_dismissal_time, notes)
  values
    (saved_game, (input ->> 'bus_departure')::time, input ->> 'pickup_location',
      (input ->> 'return_time')::time, (input ->> 'early_dismissal_time')::time,
      input ->> 'transport_notes')
  on conflict (game_id) do update set bus_departure = excluded.bus_departure,
    pickup_location = excluded.pickup_location, return_time = excluded.return_time,
    early_dismissal_time = excluded.early_dismissal_time, notes = excluded.notes;
  -- A season import saves with "post": false; its games wait for the AD to review and post them from My Teams.
  -- Every other save (one game added or changed) posts as before.
  if coalesce((input ->> 'post')::boolean, true) then
    perform shore_private.post_saved_game(saved_game, school);
  end if;
  return saved_game;
end;
$$;
revoke all on function public.save_staff_game(jsonb) from public, anon, authenticated;
grant execute on function public.save_staff_game(jsonb) to authenticated;
