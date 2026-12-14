-- Gold Pass applications, online (Alexa, December 15, 2026). Replaces the paper "Application for Shore Conference Gold
-- Pass" (applicant, school district, criterion, athletic director and principal authorization) returned to the
-- conference secretary, and records the Executive Committee's decision (approved or denied, date, comments).
--
-- Who can do what:
--   Any school's AD, whether or not the school is on the platform, submits applications for that school, sees the
--   school's applications and their decisions, and can withdraw one that is still waiting.
--   The conference office and site admins see every application and record the Executive Committee's decision.
-- The table has row security on and no direct access; everything goes through the four functions below.
--
-- New objects only: nothing existing changes. Rollback: drop the four public functions and the table.

create table public.gold_pass_applications (
  id uuid primary key default gen_random_uuid(),
  school_id text not null references public.schools(slug),
  submitted_by text not null,
  submitted_at timestamptz not null default now(),
  applicant_name text not null check (char_length(applicant_name) between 2 and 120),
  applicant_position text not null check (char_length(applicant_position) between 2 and 120),
  school_district text not null check (char_length(school_district) between 2 and 160),
  -- The form's eligibility criteria, 1 to 8 (8: others as approved by the Executive Committee).
  criterion smallint not null check (criterion between 1 and 8),
  service_details text not null check (char_length(service_details) between 10 and 2000),
  ad_name text not null check (char_length(ad_name) between 2 and 120),
  principal_name text not null check (char_length(principal_name) between 2 and 120),
  principal_approved boolean not null check (principal_approved),
  status text not null default 'submitted' check (status in ('submitted', 'approved', 'denied', 'withdrawn')),
  decision_date date,
  decision_comments text check (char_length(decision_comments) <= 2000),
  decided_by text,
  decided_at timestamptz,
  revision bigint not null default 1,
  check ((status in ('approved', 'denied')) = (decision_date is not null))
);
create index gold_pass_applications_school on public.gold_pass_applications (school_id, submitted_at desc);
alter table public.gold_pass_applications enable row level security;
revoke all on public.gold_pass_applications from anon, authenticated;

-- The signed-in person is an AD of this school (on the platform or not).
create function shore_private.is_school_ad(p_school text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.users u
    where u.email = shore_private.verified_staff_email() and u.role = 'ad' and u.school_id = p_school);
$$;
revoke all on function shore_private.is_school_ad(text) from public;

create function shore_private.gold_pass_row(a public.gold_pass_applications)
returns jsonb language sql stable security definer set search_path = '' as $$
  select to_jsonb(a) || jsonb_build_object('school_name', (select s.name from public.schools s where s.slug = a.school_id));
$$;
revoke all on function shore_private.gold_pass_row(public.gold_pass_applications) from public;

-- An AD applies for their school. Text is trimmed; the principal's approval must be confirmed.
create function public.submit_gold_pass_application(p_school text, p_application jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_email text := shore_private.verified_staff_email();
  clean text[];
  v_row public.gold_pass_applications;
  field text;
begin
  if p_school is null or not shore_private.is_school_ad(p_school) then
    raise exception 'Only the school''s athletic director can submit a Gold Pass application.' using errcode = '42501';
  end if;
  foreach field in array array['applicant_name', 'applicant_position', 'school_district', 'service_details', 'ad_name', 'principal_name'] loop
    clean := clean || regexp_replace(btrim(coalesce(p_application->>field, '')), '[[:space:]]+', ' ', 'g');
  end loop;
  if coalesce(p_application->>'criterion', '') !~ '^[1-8]$' then
    raise exception 'Choose the criterion the applicant meets.' using errcode = '22023';
  end if;
  if coalesce((p_application->>'principal_approved')::boolean, false) is not true then
    raise exception 'Confirm that the principal has approved this application.' using errcode = '22023';
  end if;
  insert into public.gold_pass_applications (school_id, submitted_by, applicant_name, applicant_position, school_district,
    criterion, service_details, ad_name, principal_name, principal_approved)
  values (p_school, v_email, clean[1], clean[2], clean[3], (p_application->>'criterion')::smallint,
    btrim(coalesce(p_application->>'service_details', '')), clean[5], clean[6], true)
  returning * into v_row;
  return shore_private.gold_pass_row(v_row);
exception when check_violation then
  raise exception 'Check the application: every field is needed, and the service details need at least a sentence.' using errcode = '22023';
end;
$$;

-- The office sees every application; an AD sees their school's.
create function public.read_gold_pass_applications(p_school text default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if shore_private.can_manage_documents() then
    return jsonb_build_object('manager', true, 'applications', coalesce((select jsonb_agg(shore_private.gold_pass_row(a)
      order by (a.status = 'submitted') desc, a.submitted_at desc) from public.gold_pass_applications a), '[]'::jsonb));
  end if;
  if p_school is null or not shore_private.is_school_ad(p_school) then
    raise exception 'This account cannot see that school''s Gold Pass applications.' using errcode = '42501';
  end if;
  return jsonb_build_object('manager', false, 'applications', coalesce((select jsonb_agg(shore_private.gold_pass_row(a)
    order by a.submitted_at desc) from public.gold_pass_applications a where a.school_id = p_school), '[]'::jsonb));
end;
$$;

-- An AD withdraws their school's application while it is still waiting for a decision.
create function public.withdraw_gold_pass_application(p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_row public.gold_pass_applications;
begin
  select * into v_row from public.gold_pass_applications where id = p_id for update;
  if v_row.id is null or not shore_private.is_school_ad(v_row.school_id) then
    raise exception 'This account cannot withdraw that application.' using errcode = '42501';
  end if;
  if v_row.status <> 'submitted' then
    raise exception 'Only an application still waiting for a decision can be withdrawn.' using errcode = '22023';
  end if;
  update public.gold_pass_applications set status = 'withdrawn', revision = revision + 1 where id = p_id returning * into v_row;
  return shore_private.gold_pass_row(v_row);
end;
$$;

-- The office records the Executive Committee's decision, or puts an application back to waiting.
create function public.decide_gold_pass_application(p_id uuid, p_status text, p_decision_date date, p_comments text,
  p_expected_revision bigint)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_row public.gold_pass_applications;
begin
  if not shore_private.can_manage_documents() then
    raise exception 'Only the conference office can record a Gold Pass decision.' using errcode = '42501';
  end if;
  if p_status not in ('approved', 'denied', 'submitted') then
    raise exception 'Choose Approved or Denied.' using errcode = '22023';
  end if;
  if p_status <> 'submitted' and p_decision_date is null then
    raise exception 'Enter the date of Executive Committee action.' using errcode = '22023';
  end if;
  select * into v_row from public.gold_pass_applications where id = p_id for update;
  if v_row.id is null or v_row.status = 'withdrawn' then
    raise exception 'That application was withdrawn or no longer exists.' using errcode = '22023';
  end if;
  if v_row.revision is distinct from p_expected_revision then
    raise exception 'Someone changed this application. Reload it before recording the decision.' using errcode = '40001';
  end if;
  update public.gold_pass_applications set status = p_status,
    decision_date = case when p_status = 'submitted' then null else p_decision_date end,
    decision_comments = nullif(btrim(coalesce(p_comments, '')), ''),
    decided_by = case when p_status = 'submitted' then null else shore_private.verified_staff_email() end,
    decided_at = case when p_status = 'submitted' then null else now() end,
    revision = revision + 1
  where id = p_id returning * into v_row;
  return shore_private.gold_pass_row(v_row);
end;
$$;

revoke all on function public.submit_gold_pass_application(text, jsonb) from public, anon;
revoke all on function public.read_gold_pass_applications(text) from public, anon;
revoke all on function public.withdraw_gold_pass_application(uuid) from public, anon;
revoke all on function public.decide_gold_pass_application(uuid, text, date, text, bigint) from public, anon;
grant execute on function public.submit_gold_pass_application(text, jsonb) to authenticated;
grant execute on function public.read_gold_pass_applications(text) to authenticated;
grant execute on function public.withdraw_gold_pass_application(uuid) to authenticated;
grant execute on function public.decide_gold_pass_application(uuid, text, date, text, bigint) to authenticated;
