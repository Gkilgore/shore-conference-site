-- Schedule Builder after sending: how far each school has got with posting a sent schedule, and one email per AD when a
-- schedule arrives. Pending Greg's approval; rename this file to the version Supabase records when it is applied.
-- New objects only: no existing table, function, permission or schedule changes. The office sees counts, never a
-- school's private details (times, places, buses). Undo with the file of the same name in supabase/rollbacks/.

-- Which ADs have been emailed about which sent schedule, so trying again never emails anyone twice.
create table public.schedule_emails (
  build_id uuid not null references public.schedule_builds(id) on delete cascade,
  school_id text not null references public.schools(slug),
  email text not null,
  sent_at timestamptz not null default now(),
  primary key (build_id, school_id, email)
);
alter table public.schedule_emails enable row level security;
revoke all on public.schedule_emails from public, anon, authenticated;

-- One row per school in each sent schedule this account manages. A Boys and Girls matchup counts once, and counts as
-- posted when both teams' games are. waits: the school runs its schedule here, so its AD is the one to post. Otherwise
-- the game already shows from the conference's schedule or from the other school's post.
create function public.read_schedule_progress()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(p) order by p.build_id, p.school_name), '[]'::jsonb) from (
    select m.build_id, m.school_id, s.name as school_name, count(*)::integer as games,
      (count(*) filter (where m.posted))::integer as posted,
      shore_private.school_runs_schedule(m.school_id) as waits,
      exists (select 1 from public.users u where u.role = 'ad' and u.school_id = m.school_id) as has_ad,
      (select count(*)::integer from public.users u where u.role = 'ad' and u.school_id = m.school_id
        and not exists (select 1 from public.schedule_emails e
          where e.build_id = m.build_id and e.school_id = m.school_id and e.email = lower(btrim(u.email)))) as to_email,
      (select max(e.sent_at) from public.schedule_emails e where e.build_id = m.build_id and e.school_id = m.school_id) as emailed_at
    from (select a.build_id, a.school_id, a.match_id, bool_and(a.posted_at is not null) as posted
      from public.schedule_assignments a join public.schedule_builds b on b.id = a.build_id
      where b.state = 'sent' and shore_private.can_manage_saved_build(b.created_by_email)
      group by a.build_id, a.school_id, a.match_id) m
    join public.schools s on s.slug = m.school_id
    group by m.build_id, m.school_id, s.name) p;
$$;

-- The ADs still to email about one sent schedule, for the schedule-email function. Only someone who manages the
-- schedule from the conference side can ask, and only for schools the schedule was sent to.
create function shore_private.check_schedule_email(p_build uuid)
returns public.schedule_builds language plpgsql stable security definer set search_path = '' as $$
declare build public.schedule_builds;
begin
  select * into build from public.schedule_builds where id = p_build;
  if build.id is null or not (shore_private.builder_access(null, true)
      or coalesce(build.created_by_email = public.my_conference_scheduling(), false)) then
    raise exception 'This account cannot email ADs about that schedule.' using errcode = '42501';
  end if;
  if build.state <> 'sent' then
    raise exception 'Send the schedule before emailing ADs.' using errcode = '22023';
  end if;
  return build;
end;
$$;
revoke all on function shore_private.check_schedule_email(uuid) from public, anon, authenticated;

create function public.schedule_email_recipients(p_build uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare build public.schedule_builds := shore_private.check_schedule_email(p_build);
begin
  return jsonb_build_object(
    'schedule', (select jsonb_object_agg(k, build.document->'setup'->k)
      from unnest(array['sport', 'gender', 'level', 'season', 'year', 'division']) k),
    'recipients', coalesce((select jsonb_agg(to_jsonb(r) order by r.school_id, r.email) from (
      select distinct lower(btrim(u.email)) as email, a.school_id, s.name as school_name, a.games,
        shore_private.school_on_platform(a.school_id) as on_platform
      from (select school_id, count(distinct match_id)::integer as games from public.schedule_assignments
        where build_id = build.id group by school_id) a
      join public.schools s on s.slug = a.school_id
      join public.users u on u.role = 'ad' and u.school_id = a.school_id
      where not exists (select 1 from public.schedule_emails e
        where e.build_id = build.id and e.school_id = a.school_id and e.email = lower(btrim(u.email)))) r), '[]'::jsonb));
end;
$$;

-- Records the emails the provider accepted. Rows that aren't an AD of a school in this schedule are ignored.
create function public.record_schedule_emails(p_build uuid, p_sent jsonb)
returns integer language plpgsql security definer set search_path = '' as $$
declare build public.schedule_builds := shore_private.check_schedule_email(p_build); saved integer;
begin
  insert into public.schedule_emails (build_id, school_id, email)
  select distinct build.id, x.school_id, lower(btrim(x.email))
  from jsonb_to_recordset(p_sent) as x(school_id text, email text)
  join public.users u on u.role = 'ad' and u.school_id = x.school_id and lower(btrim(u.email)) = lower(btrim(x.email))
  where exists (select 1 from public.schedule_assignments a where a.build_id = build.id and a.school_id = x.school_id)
  on conflict do nothing;
  get diagnostics saved = row_count;
  return saved;
end;
$$;

revoke all on function public.read_schedule_progress(), public.schedule_email_recipients(uuid),
  public.record_schedule_emails(uuid, jsonb) from public, anon;
grant execute on function public.read_schedule_progress(), public.schedule_email_recipients(uuid),
  public.record_schedule_emails(uuid, jsonb) to authenticated;
