-- Divisional games (Greg, December 12): a game an AD posts from a conference assignment is marked Divisional on the
-- public calendars and cannot be deleted by ADs. ADs may still change every detail. The conference office and site
-- admins may delete one. Pending production review. No existing rows are rewritten.

-- A game is divisional when a posted conference assignment points at it. Only save_schedule_assignment sets that
-- link, and browsers cannot write assignments, so the mark cannot be added or removed from a browser.
create function shore_private.is_divisional_game(p_game uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.schedule_assignments a where a.game_id = p_game);
$$;
revoke all on function shore_private.is_divisional_game(uuid) from public, anon;
grant execute on function shore_private.is_divisional_game(uuid) to authenticated;

-- Staff pages read it with each game (select=*,divisional); RLS on games still decides which games are visible.
create function public.divisional(g public.games)
returns boolean language sql stable set search_path = '' as $$
  select shore_private.is_divisional_game(g.id);
$$;
revoke all on function public.divisional(public.games) from public, anon;
grant execute on function public.divisional(public.games) to authenticated;

-- Covers every delete path, including a direct table delete allowed by the games write policy.
create function shore_private.keep_divisional_game()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if shore_private.is_divisional_game(old.id) and not shore_private.builder_access(null, true) then
    raise exception 'Divisional games can''t be deleted. Mark the game Canceled if it won''t be played.' using errcode = '42501';
  end if;
  return old;
end;
$$;
revoke all on function shore_private.keep_divisional_game() from public, anon, authenticated;
create trigger keep_divisional_game before delete on public.games
  for each row execute function shore_private.keep_divisional_game();

-- The office cannot edit or post school games, so this removes the game and its public copy itself.
create function shore_private.delete_divisional_game(p_id uuid, p_revision integer)
returns void language plpgsql security definer set search_path = '' as $$
declare game public.games;
begin
  select * into game from public.games where id = p_id for update;
  if game.id is null or not shore_private.is_divisional_game(p_id) or not shore_private.builder_access(null, true) then
    raise exception 'This account cannot delete that game.' using errcode = '42501';
  end if;
  if game.revision is distinct from p_revision then
    raise exception 'The game changed. Reload the schedule and try again.' using errcode = '40001';
  end if;
  delete from public.games where id = p_id;
  delete from public.published_games where id = p_id and school_id = game.school_id;
end;
$$;
revoke all on function shore_private.delete_divisional_game(uuid, integer) from public, anon;
grant execute on function shore_private.delete_divisional_game(uuid, integer) to authenticated;

-- Same as 20261113005231_post_on_save, plus the divisional path for the conference office and site admins.
create or replace function public.delete_staff_game(p_id uuid, p_revision integer)
returns void language plpgsql set search_path = '' as $$
declare
  school text;
  removed uuid;
begin
  if shore_private.is_divisional_game(p_id) and shore_private.builder_access(null, true) then
    perform shore_private.delete_divisional_game(p_id, p_revision);
    return;
  end if;
  select g.school_id into school from public.games g where g.id = p_id;
  if school is null or not shore_private.can_manage_schedule(school) then
    raise exception 'This account cannot delete that game.' using errcode = '42501';
  end if;
  delete from public.games g where g.id = p_id and g.revision = p_revision returning g.id into removed;
  if removed is null then
    raise exception 'The game changed. Reload the schedule and try again.' using errcode = '40001';
  end if;
  perform shore_private.post_saved_game(p_id, school);
end;
$$;

-- Same as 20261211120000_multi_team_games, plus the Divisional mark. Other games keep the same public copy.
create or replace function shore_private.public_game_payload(g public.games)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('id',g.id,'school_id',g.school_id,'team_id',g.team_id,
    'game_date',g.game_date,'start_time',g.start_time,'home_away',g.home_away,
    'opponent_school_id',g.opponent_school_id,'opponent_directory_slug',g.opponent_directory_slug,
    'opponent_name',g.opponent_name,'location',g.location,'status',g.status,'notes',g.notes,
    'teams',jsonb_build_object('sport',t.sport,'gender',t.gender,'level',t.level,'season',t.season),
    'transportation',jsonb_build_object('bus_departure',tr.bus_departure,'pickup_location',tr.pickup_location,
      'return_time',tr.return_time) ||
      case when tr.early_dismissal_time is null then '{}'::jsonb
        else jsonb_build_object('early_dismissal_time',tr.early_dismissal_time) end)
    -- Only what a game has: a regular game with one opponent keeps the same public copy it always had.
    || case when g.game_type = 'Scrimmage' then jsonb_build_object('game_type','Scrimmage') else '{}'::jsonb end
    || case when shore_private.is_divisional_game(g.id) then jsonb_build_object('divisional',true) else '{}'::jsonb end
    || coalesce((select jsonb_build_object('extra_opponents', jsonb_agg(jsonb_build_object(
        'opponent_school_id',o.opponent_school_id,'opponent_directory_slug',o.opponent_directory_slug,
        'opponent_name',o.opponent_name) order by o.position))
      from public.game_opponents o where o.game_id = g.id having count(*) > 0), '{}'::jsonb)
  from public.teams t left join public.transportation tr on tr.game_id=g.id where t.id=g.team_id;
$$;

-- Same as 20261212011552_schedule_builder, with two changes: the same-date check compares the resolved sport
-- (so "Soccer" finds a game on a "Boys Soccer" team), and the public copy is refreshed once the assignment
-- links its game, so a newly posted divisional game carries its mark.
create or replace function shore_private.save_schedule_assignment(p_id uuid,p_revision integer,p_document jsonb,p_post boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare assignment public.schedule_assignments; doc jsonb; saved_game uuid;
begin
  select * into assignment from public.schedule_assignments where id=p_id for update;
  if assignment.id is null or not shore_private.builder_access(assignment.school_id,false) then
    raise exception 'This account cannot edit that school assignment.' using errcode='42501';
  end if;
  if assignment.revision<>p_revision or assignment.posted_at is not null then
    raise exception 'This assignment changed or was already posted. Reopen the school schedule.' using errcode='40001';
  end if;
  if p_post is null or jsonb_typeof(p_document) is distinct from 'object' then
    raise exception 'Invalid assignment.' using errcode='22023';
  end if;
  -- The owner and a fresh game identity always come from the locked assignment, never the browser.
  doc := (p_document - 'id' - 'revision' - 'team_id' - 'import_batch') || jsonb_build_object('school_id',assignment.school_id);
  if coalesce(doc->>'gender','') not in ('Girls','Boys','Coed')
    or coalesce(doc->>'level','') not in ('Varsity','JV','Freshman')
    or coalesce(doc->>'season','') not in ('Fall','Winter','Spring')
    or coalesce(length(btrim(doc->>'sport')),0) not between 1 and 60
    or coalesce(doc->>'home_away','') not in ('Home','Away')
    or coalesce(doc->>'game_date','') !~ '^\d{4}-\d{2}-\d{2}$'
    or (doc->>'game_date')::date::text <> doc->>'game_date' then
    raise exception 'Check the team, date and home/away.' using errcode='22023';
  end if;
  if p_post then
    if exists(select 1 from public.games g join public.teams t on t.id=g.team_id
      where g.school_id=assignment.school_id and g.game_date=(doc->>'game_date')::date and g.status<>'Canceled'
        and coalesce(shore_private.team_sport_name(t.sport,t.gender),lower(btrim(t.sport)))
          = coalesce(shore_private.team_sport_name(doc->>'sport',doc->>'gender'),lower(btrim(doc->>'sport')))
        and t.gender=doc->>'gender' and t.level=doc->>'level') then
      raise exception 'This team already has a game on that date. Check the school schedule before posting.' using errcode='22023';
    end if;
    -- Existing save validates details and posts only this school's game; nothing is saved on receipt or private edits.
    saved_game := public.save_staff_game(doc);
  end if;
  update public.schedule_assignments set document=doc,revision=revision+1,game_id=saved_game,
    posted_at=case when p_post then now() else null end where id=assignment.id returning * into assignment;
  if p_post then perform shore_private.post_saved_game(saved_game, assignment.school_id); end if;
  return jsonb_build_object('id',assignment.id,'revision',assignment.revision,'game_id',assignment.game_id);
end;
$$;
