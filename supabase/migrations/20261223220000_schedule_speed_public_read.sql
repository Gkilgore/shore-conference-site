-- Speeds up the read behind every public calendar without changing what it returns (audit item DB-01).
-- 1. Each function used its inner read several times, and PostgreSQL ran it again for each use: six full reads per
--    request. "offset 0" makes PostgreSQL run it once and reuse the answer.
-- 2. Marking divisional games looked through every conference assignment once per game. The index finds them directly.
-- The rest of both functions is their current production text. "create or replace" keeps their permissions; never drop
-- them. No rows change. Undo: supabase/rollbacks/20261223220000_schedule_speed_public_read.sql.

create index if not exists schedule_assignments_game_id_idx
  on public.schedule_assignments (game_id) where game_id is not null;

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
  from (select shore_private.read_schedule_without_platform(p_school) base offset 0) schedule;
$function$

;

CREATE OR REPLACE FUNCTION shore_private.read_schedule_without_moves(p_school text DEFAULT NULL::text)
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
  ) from (select shore_private.read_school_published_schedule(p_school) base offset 0) regular;
$function$

;
