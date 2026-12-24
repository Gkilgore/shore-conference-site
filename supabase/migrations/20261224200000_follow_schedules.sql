-- Following other schools' schedules: a per-school setting (Greg, December 24, 2026).
--
-- schools.follows_schedules says a school has a login here but isn't the one running the schedule. In a game against a
-- school that runs its own schedule here, that school's version shows, home or away. It starts off for every school, so
-- applying this changes nothing on the live site. It is separate from platform_access: a following school's AD keeps
-- every tool, and can turn the setting off again. platform_access takes the tools away and only the office changes it.
--
-- The school's own AD, the conference office and site admins change it, through set_follows_schedules. The public calendar
-- function reads the column itself, so read_published_schedule and game_link_status are not replaced here.
-- Undo: supabase/rollbacks/20261224200000_follow_schedules.sql.

alter table public.schools add column follows_schedules boolean not null default false;

-- Uses the calendar and runs its own schedule on it.
create function shore_private.school_runs_schedule(p_school text)
returns boolean language sql stable security definer set search_path = '' as $$
  select shore_private.school_on_platform(p_school)
    and coalesce((select not s.follows_schedules from public.schools s where s.slug = p_school), false);
$$;
revoke all on function shore_private.school_runs_schedule(text) from public;

create function public.set_follows_schedules(p_school text, p_on boolean)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.users u where u.email = shore_private.verified_staff_email()
      and (u.role in ('conference_office', 'site_admin')
        or (u.role = 'ad' and u.school_id = p_school and shore_private.school_on_platform(p_school)))) then
    raise exception 'This account cannot change that school''s schedule setting.' using errcode = '42501';
  end if;
  if p_on is null or not exists (select 1 from public.schools s where s.slug = p_school) then
    raise exception 'Choose a school and on or off.' using errcode = '22023';
  end if;
  update public.schools set follows_schedules = p_on where slug = p_school;
  return p_on;
end;
$$;
revoke all on function public.set_follows_schedules(text, boolean) from public, anon;
grant execute on function public.set_follows_schedules(text, boolean) to authenticated;

-- Conference schedule assignments shown until a school posts the game. The current definition with two changes: a
-- following school counts like one that isn't on the platform, and its own posting doesn't take the assignment away
-- while the school that runs its schedule hasn't posted.
create or replace function shore_private.read_schedule_builder_defaults()
 returns jsonb
 language sql
 stable security definer
 set search_path to ''
as $function$
  select coalesce(jsonb_agg(jsonb_build_object('id','builder-'||b.id::text||'-'||m.id::text,
    'home',m.home,'away',m.away,'date',m.date,'sport',b.document->'setup'->>'sport',
    'gender',b.document->'setup'->>'gender','level',b.document->'setup'->>'level',
    'season',b.document->'setup'->>'season','revision',b.revision,'updated_at',b.sent_at)), '[]'::jsonb)
  from public.schedule_builds b cross join lateral jsonb_to_recordset(b.document->'games') as m(id integer,date text,home text,away text)
  where b.state='sent'
    and (not shore_private.school_runs_schedule(m.home)
      or not shore_private.school_runs_schedule(m.away))
    and not exists(select 1 from public.schedule_assignments a join public.published_games p on p.id=a.game_id
      where a.build_id=b.id and a.match_id=m.id
        and (shore_private.school_runs_schedule(a.school_id)
          or not (shore_private.school_runs_schedule(m.home) or shore_private.school_runs_schedule(m.away))));
$function$;
