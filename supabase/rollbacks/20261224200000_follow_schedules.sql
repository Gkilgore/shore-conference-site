-- Undoes 20261224200000_follow_schedules.sql. Every school goes back to running its own schedule; no game is touched.
-- Run only with Greg's approval, then record it. The calendar function works with or without the column.
begin;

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

drop function public.games_on_other_dates(text);
drop function public.set_follows_schedules(text, boolean);
drop function shore_private.school_runs_schedule(text);
alter table public.schools drop column follows_schedules;
commit;
