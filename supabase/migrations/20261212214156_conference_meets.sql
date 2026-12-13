-- Conference meets (Greg, December 12): championships and other multi-school events, such as divisional and Shore
-- Conference championship meets, that the conference office posts straight to the calendars. A meet has one or more
-- days; each day shows on the conference calendar and on every participating school's calendar and feed. Saving
-- posts it; schools do not confirm. Only the conference office and site admins add, change or remove meets.
create table public.conference_meets (
  id uuid primary key default gen_random_uuid(),
  revision integer not null default 1 check (revision > 0),
  document jsonb not null check (jsonb_typeof(document) = 'object' and octet_length(document::text) <= 65536),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by text
);
alter table public.conference_meets enable row level security;
revoke all on public.conference_meets from anon, authenticated;
grant select on public.conference_meets to anon, authenticated, service_role;
create policy conference_meets_read on public.conference_meets for select to anon, authenticated using (true);

-- Checks a meet and returns it tidied: official sport name, trimmed text, every day with an identity and a status.
create function shore_private.conference_meet_document(p_document jsonb)
returns jsonb language plpgsql stable set search_path = '' as $$
declare doc jsonb := p_document; sport text; days jsonb := '[]'; day jsonb;
begin
  if jsonb_typeof(doc) is distinct from 'object' then raise exception 'Invalid meet.' using errcode='22023'; end if;
  sport := shore_private.team_sport_name(doc->>'sport', null);
  if coalesce(length(btrim(doc->>'title')),0) not between 1 and 100 or sport is null
    or coalesce(doc->>'gender','') not in ('Boys','Girls','Boys and Girls','Coed')
    or coalesce(doc->>'level','') not in ('Varsity','JV','Freshman')
    or coalesce(doc->>'season','') not in ('Fall','Winter','Spring')
    or coalesce(length(doc->>'notes'),0) > 1000 then
    raise exception 'Enter a title, sport, gender, level and season.' using errcode='22023';
  end if;
  if jsonb_typeof(doc->'schools') is distinct from 'array' or jsonb_array_length(doc->'schools') not between 1 and 80
    or exists(select 1 from jsonb_array_elements(doc->'schools') s where jsonb_typeof(s) is distinct from 'string'
      or not exists(select 1 from public.schools x where x.slug = s#>>'{}' and x.is_conference_member))
    or (select count(distinct s) from jsonb_array_elements_text(doc->'schools') s) <> jsonb_array_length(doc->'schools') then
    raise exception 'Choose the participating conference schools.' using errcode='22023';
  end if;
  if jsonb_typeof(doc->'days') is distinct from 'array' or jsonb_array_length(doc->'days') not between 1 and 10 then
    raise exception 'Add one to ten days.' using errcode='22023';
  end if;
  for day in select value from jsonb_array_elements(doc->'days') loop
    if jsonb_typeof(day) is distinct from 'object' or coalesce(day->>'id','') !~ '^[a-z0-9-]{1,40}$'
      or coalesce(day->>'date','') !~ '^\d{4}-\d{2}-\d{2}$'
      or (day->>'start_time' is not null and day->>'start_time' !~ '^([01]\d|2[0-3]):[0-5]\d$')
      or coalesce(length(day->>'location'),0) > 120 or coalesce(length(day->>'notes'),0) > 500
      or coalesce(day->>'status','Scheduled') not in ('Scheduled','Postponed','Canceled') then
      raise exception 'Check each day''s date, time, location and status.' using errcode='22023';
    end if;
    begin
      -- "2027-02-30" passes the pattern but is not a date.
      if (day->>'date')::date::text <> day->>'date' then raise exception 'not a date'; end if;
    exception when others then
      raise exception 'Check each day''s date, time, location and status.' using errcode='22023';
    end;
    days := days || jsonb_build_array(jsonb_build_object('id',day->>'id','date',day->>'date','start_time',day->>'start_time',
      'location',btrim(coalesce(day->>'location','')),'status',coalesce(day->>'status','Scheduled'),'notes',btrim(coalesce(day->>'notes',''))));
  end loop;
  if (select count(distinct d->>'id') from jsonb_array_elements(days) d) <> jsonb_array_length(days) then
    raise exception 'Each day needs its own identity.' using errcode='22023';
  end if;
  return jsonb_build_object('title',btrim(doc->>'title'),'sport',sport,'gender',doc->>'gender','level',doc->>'level',
    'season',doc->>'season','schools',doc->'schools','days',days,'notes',btrim(coalesce(doc->>'notes','')));
end;
$$;

-- Saving posts the meet. A stale revision is refused so an older tab cannot overwrite a newer change.
create function shore_private.save_conference_meet(p_id uuid, p_revision integer, p_document jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare saved public.conference_meets; doc jsonb;
begin
  if not shore_private.builder_access(null, true) then
    raise exception 'Only the conference office can post a meet.' using errcode='42501';
  end if;
  doc := shore_private.conference_meet_document(p_document);
  if p_id is null then
    insert into public.conference_meets(document, updated_by) values (doc, shore_private.verified_staff_email()) returning * into saved;
  else
    update public.conference_meets set document=doc, revision=revision+1, updated_at=now(), updated_by=shore_private.verified_staff_email()
      where id=p_id and revision=p_revision returning * into saved;
    if saved.id is null then
      raise exception 'Someone changed this meet. Reopen it before saving.' using errcode='40001';
    end if;
  end if;
  return to_jsonb(saved);
end;
$$;

create function shore_private.delete_conference_meet(p_id uuid, p_revision integer)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not shore_private.builder_access(null, true) then
    raise exception 'Only the conference office can remove a meet.' using errcode='42501';
  end if;
  delete from public.conference_meets where id=p_id and revision=p_revision;
  if not found then raise exception 'Someone changed this meet. Reopen it before removing.' using errcode='40001'; end if;
end;
$$;

revoke all on function shore_private.conference_meet_document(jsonb), shore_private.save_conference_meet(uuid,integer,jsonb),
  shore_private.delete_conference_meet(uuid,integer) from public, anon, authenticated;
grant execute on function shore_private.save_conference_meet(uuid,integer,jsonb), shore_private.delete_conference_meet(uuid,integer) to authenticated;
create function public.save_conference_meet(p_id uuid, p_revision integer, p_document jsonb)
returns jsonb language sql set search_path = '' as $$ select shore_private.save_conference_meet(p_id, p_revision, p_document); $$;
create function public.delete_conference_meet(p_id uuid, p_revision integer)
returns void language sql set search_path = '' as $$ select shore_private.delete_conference_meet(p_id, p_revision); $$;
revoke all on function public.save_conference_meet(uuid,integer,jsonb), public.delete_conference_meet(uuid,integer) from public, anon;
grant execute on function public.save_conference_meet(uuid,integer,jsonb), public.delete_conference_meet(uuid,integer) to authenticated;
