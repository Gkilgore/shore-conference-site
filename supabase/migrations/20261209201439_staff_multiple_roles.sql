-- One email can hold more than one kind of staff access, for example the conference president who is also
-- a school's AD. Each access is its own row in public.users, keyed by email and role (one school per AD row).
-- Permission checks already ask "does any of this person's rows allow it", so they see every access the
-- person holds. The dashboard lets the person switch which workspace they are working in.
-- Functions that read a single acting row now pick the highest access: site admin, then conference admin, then AD.

alter table public.users drop constraint users_pkey;
alter table public.users add primary key (email, role);

create function shore_private.staff_actor()
returns public.users language sql stable security definer set search_path = '' as $$
  select u from public.users u
  where u.email = shore_private.verified_staff_email()
  order by case u.role when 'site_admin' then 0 when 'conference_office' then 1 else 2 end
  limit 1;
$$;
revoke all on function shore_private.staff_actor() from public, anon, authenticated;
grant execute on function shore_private.staff_actor() to authenticated;

create or replace function shore_private.tournament_actor()
returns public.users language sql stable security definer set search_path='' as $$
  select shore_private.staff_actor();
$$;

create or replace function shore_private.list_staff_access()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare actor public.users; accounts jsonb;
begin
  actor := shore_private.staff_actor();
  if actor.role is null or actor.role not in ('site_admin','conference_office') then
    raise exception 'This account cannot manage staff access.' using errcode='42501';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('email',u.email,'name',u.name,'role',u.role,
    'school_id',u.school_id,'access_revision',u.access_revision) order by u.role,u.school_id,u.email),'[]'::jsonb)
  into accounts from public.users u
  where actor.role='site_admin' or u.role='ad' or u.email=actor.email;
  return jsonb_build_object('actor_role',actor.role,'accounts',accounts);
end;
$$;

-- Each call adds, changes or removes one access row. A change or removal names its row by the revision the
-- reviewer saw (revisions are unique), so editing one access never touches the person's other access.
-- Adding access for an email that already has some adds a second row. A conference admin manages School AD
-- rows only, and only for people whose every access is School AD. Nobody changes their own access, and
-- site admin rows are never changed here.
create or replace function shore_private.manage_staff_access(p_email text,p_name text,p_role text,p_school text,
  p_expected_revision bigint default null,p_remove boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor public.users; previous public.users; saved public.users;
  target_address text := lower(btrim(p_email));
  target_name text := coalesce(nullif(btrim(p_name),''),lower(btrim(p_email)));
  directory_name text;
begin
  perform pg_advisory_xact_lock(hashtextextended('shore.staff_access',0));
  actor := shore_private.staff_actor();
  if actor.role is null or actor.role not in ('site_admin','conference_office') then
    raise exception 'This account cannot manage staff access.' using errcode='42501';
  end if;
  if target_address is null or char_length(target_address)>254 or target_address !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
    or char_length(target_name)>100 then
    raise exception 'Enter a valid invited email and a name of up to 100 characters.' using errcode='22023';
  end if;
  if target_address=actor.email then raise exception 'You cannot change your own access here.' using errcode='42501'; end if;
  perform 1 from public.users u where u.email=target_address for update;
  if p_expected_revision is not null then
    select * into previous from public.users u where u.email=target_address and u.access_revision=p_expected_revision;
    if previous.email is null then
      raise exception 'This account changed. Reload access and review it again.' using errcode='40001';
    end if;
  elsif p_remove then
    raise exception 'This account changed. Reload access and review it again.' using errcode='40001';
  end if;
  if previous.role='site_admin' or p_role is null or p_role not in ('ad','conference_office')
    or (actor.role='conference_office' and (p_role<>'ad' or exists(
      select 1 from public.users u where u.email=target_address and u.role<>'ad'))) then
    raise exception 'This account cannot manage that kind of access.' using errcode='42501';
  end if;
  if p_remove then
    delete from public.users u where u.email=target_address and u.role=previous.role;
    insert into public.staff_access_audit(actor_email,target_email,action,before_access)
    values(actor.email,target_address,'revoked',to_jsonb(previous));
    return jsonb_build_object('removed',true,'email',target_address,'role',previous.role);
  end if;
  if exists(select 1 from public.users u where u.email=target_address and u.role=p_role
    and u.role is distinct from previous.role) then
    raise exception 'This person already has that access. Edit that row instead.' using errcode='23505';
  end if;
  if p_role='ad' and p_school is null then
    raise exception 'Choose a school for AD access.' using errcode='22023';
  elsif p_role='ad' and actor.role='conference_office' and not exists(
    select 1 from public.schools s where s.slug=p_school and s.is_conference_member
  ) then
    raise exception 'Choose a member school for AD access.' using errcode='22023';
  elsif p_role='ad' and actor.role='site_admin' and not exists(
    select 1 from public.schools s where s.slug=p_school
  ) then
    select d.name into directory_name from public.opponent_directory d where d.slug=p_school;
    if directory_name is null then raise exception 'Choose a school from the directory.' using errcode='22023'; end if;
    insert into public.schools(slug,name,is_conference_member) values(p_school,directory_name,false)
    on conflict (slug) do nothing;
  elsif p_role<>'ad' and p_school is not null then
    raise exception 'Conference admins do not have an assigned school.' using errcode='22023';
  end if;
  if p_role='ad' and not exists(select 1 from public.schools s where s.slug=p_school) then
    raise exception 'Choose a school from the directory.' using errcode='22023';
  end if;
  if previous.email is null then
    insert into public.users(email,name,role,school_id) values(target_address,target_name,p_role,p_school) returning * into saved;
  else
    update public.users u set name=target_name,role=p_role,school_id=p_school,
      access_revision=nextval('shore_private.staff_access_revision_seq')
    where u.email=target_address and u.role=previous.role returning * into saved;
  end if;
  -- One person, one name: the person's other access rows take the same name.
  update public.users u set name=target_name where u.email=target_address and u.role<>p_role and u.name<>target_name;
  insert into public.staff_access_audit(actor_email,target_email,action,before_access,after_access)
  values(actor.email,target_address,case when previous.email is null then 'added' else 'updated' end,
    case when previous.email is null then null else to_jsonb(previous) end,to_jsonb(saved));
  if directory_name is not null then
    insert into public.school_opponents(school_id,opponent_slug)
    select p_school,d.slug
    from public.opponent_directory d
    where d.slug<>p_school and exists(
      select 1 from public.users u where u.role='ad' and u.school_id=d.slug
    )
    on conflict do nothing;
  end if;
  return jsonb_build_object('email',saved.email,'name',saved.name,'role',saved.role,
    'school_id',saved.school_id,'access_revision',saved.access_revision);
end;
$$;

-- Same as before (20261118025903_private_opponents), with the caller's highest access deciding.
create or replace function public.import_opponent_directory(p_rows jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor_role text; imported integer;
begin
  actor_role := (shore_private.staff_actor()).role;
  if actor_role is distinct from 'site_admin' then
    raise exception 'Only a site admin can update the school list.' using errcode = '42501';
  end if;
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) > 2000 then
    raise exception 'Upload up to 2,000 schools at a time.' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_rows) item
    where jsonb_typeof(item) is distinct from 'object'
      or char_length(btrim(coalesce(item->>'name',''))) not between 1 and 100
      or coalesce(item->>'slug','') !~ '^[a-z0-9]+(-[a-z0-9]+)*$'
      or char_length(coalesce(item->>'slug','')) > 80
      or item->>'slug' <> trim(both '-' from regexp_replace(lower(item->>'name'), '[^a-z0-9]+', '-', 'g'))
      or char_length(coalesce(item->>'address','')) > 300
  ) or exists (
    select 1 from jsonb_array_elements(p_rows) item
    group by item->>'slug' having count(*) > 1
  ) then
    raise exception 'Each row needs a unique school name, matching slug and optional address.' using errcode = '22023';
  end if;
  insert into public.opponent_directory(slug,name,address,source)
  select item->>'slug', btrim(item->>'name'), nullif(btrim(item->>'address'),''),
    'njsiaa' from jsonb_array_elements(p_rows) item
  where not exists (
    select 1 from public.opponent_directory d
    where d.source = 'conference' and (
      lower(d.name) = lower(regexp_replace(item->>'name', ' (high school|school)$', '', 'i'))
      or (item->>'name', d.slug) in (
        ('Middletown High School North','middletown-north'),
        ('Middletown High School South','middletown-south'),
        ('Ocean Academy Charter School','ocean-academy'),
        ('Ranney School','ranney-school'),
        ('St. Rose High School','saint-rose'),
        ('Toms River High School East','toms-river-east'),
        ('Toms River High School North','toms-river-north'),
        ('Toms River High School South','toms-river-south'),
        ('Wall High School','wall-township')
      )
    )
  )
  on conflict (slug) do update set name = excluded.name, address = excluded.address,
    updated_at = statement_timestamp()
  where public.opponent_directory.source = 'njsiaa';
  get diagnostics imported = row_count;
  return jsonb_build_object('imported',imported);
end;
$$;
revoke all on function public.import_opponent_directory(jsonb) from public, anon, authenticated;
grant execute on function public.import_opponent_directory(jsonb) to authenticated;
