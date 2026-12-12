-- Saved schools become one shared list (Greg, December 11, 2026). When an AD adds an opponent that isn't in the
-- directory, the game editor offers to save it, and every invited staff account can then pick it. The save checks the
-- whole directory first, so a school already listed (by any AD, the conference or the NJSIAA roster) is reused.
-- Site admins keep the list tidy: rename, remove and merge duplicates. Those edits affect future picks only:
-- a removed or merged entry is hidden from search, and games keep the name and link they were saved with.

alter table public.opponent_directory
  add column hidden_at timestamptz,
  add column merged_into text references public.opponent_directory(slug) on delete set null;

drop policy "Read own saved schools" on public.opponent_directory;
create policy "Read saved schools" on public.opponent_directory for select to authenticated
  using (source = 'custom' and exists (select 1 from public.users u
    where u.email = (select shore_private.verified_staff_email())));

create or replace function public.save_custom_opponent(p_school text, p_name text, p_address text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare normalized_name text := regexp_replace(btrim(coalesce(p_name,'')), '[[:space:]]+', ' ', 'g');
  normalized_address text := nullif(btrim(p_address),'');
  conference_alias text := case lower(normalized_name)
    when 'middletown high school north' then 'middletown-north'
    when 'middletown high school south' then 'middletown-south'
    when 'ocean academy charter school' then 'ocean-academy'
    when 'st. rose high school' then 'saint-rose'
    when 'toms river high school east' then 'toms-river-east'
    when 'toms river high school north' then 'toms-river-north'
    when 'toms river high school south' then 'toms-river-south'
    when 'wall high school' then 'wall-township'
  end;
  found public.opponent_directory; new_slug text; inserted boolean := false;
begin
  if not exists (select 1 from public.users u where u.email = shore_private.verified_staff_email()
    and (u.role = 'site_admin' or (u.role = 'ad' and u.school_id = p_school))) then
    raise exception 'This account cannot edit that school.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.schools s where s.slug = p_school)
    or char_length(normalized_name) not between 1 and 100
    or char_length(coalesce(normalized_address,'')) > 300 then
    raise exception 'Enter a school name of up to 100 characters and an address of up to 300 characters.'
      using errcode = '22023';
  end if;
  if exists (select 1 from public.schools s where s.slug = p_school
    and (lower(s.name) = lower(regexp_replace(normalized_name, ' (high school|school)$', '', 'i'))
      or s.slug = conference_alias)) then
    raise exception 'Your school cannot be its own opponent.' using errcode = '22023';
  end if;
  -- One lock per name across all schools, so two ADs saving the same school at once get one entry.
  perform pg_advisory_xact_lock(hashtextextended('opponent:' || lower(normalized_name),0));
  select * into found from public.opponent_directory d
    where lower(d.name) = lower(normalized_name)
      or (d.source = 'conference' and
        (lower(d.name) = lower(regexp_replace(normalized_name, ' (high school|school)$', '', 'i'))
          or d.slug = conference_alias))
    order by case d.source when 'conference' then 0 when 'njsiaa' then 1 else 2 end, d.hidden_at nulls first, d.slug
    limit 1;
  -- A merged duplicate points to the entry it was merged into; a removed entry is listed again.
  if found.merged_into is not null then
    select * into found from public.opponent_directory where slug = found.merged_into;
  elsif found.hidden_at is not null then
    update public.opponent_directory set hidden_at = null, updated_at = statement_timestamp()
      where slug = found.slug returning * into found;
  end if;
  if found.slug is null then
    new_slug := left(trim(both '-' from regexp_replace(lower(normalized_name), '[^a-z0-9]+', '-', 'g')), 54)
      || '-' || substr(md5(p_school || ':' || lower(normalized_name)),1,12);
    insert into public.opponent_directory(slug,name,address,source,added_by_school)
      values(new_slug,normalized_name,normalized_address,'custom',p_school);
    select * into found from public.opponent_directory where slug = new_slug;
    inserted := true;
  end if;
  return jsonb_build_object('slug',found.slug,'name',found.name,'address',found.address,
    'source',found.source,'added_by_school',found.added_by_school,'added',inserted);
end;
$$;

create or replace function public.rename_custom_opponent(p_slug text, p_name text, p_address text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare found public.opponent_directory;
  normalized_name text := regexp_replace(btrim(coalesce(p_name,'')), '[[:space:]]+', ' ', 'g');
  normalized_address text := nullif(btrim(p_address),'');
begin
  if not exists (select 1 from public.users u where u.email = shore_private.verified_staff_email()
    and u.role = 'site_admin') then
    raise exception 'Only site admins can change saved schools.' using errcode = '42501';
  end if;
  select * into found from public.opponent_directory where slug = p_slug for update;
  if found.slug is null or found.source <> 'custom' or found.hidden_at is not null then
    raise exception 'Only listed saved schools can be changed.' using errcode = '22023';
  end if;
  if char_length(normalized_name) not between 1 and 100
    or char_length(coalesce(normalized_address,'')) > 300 then
    raise exception 'Check the school name and address.' using errcode = '22023';
  end if;
  update public.opponent_directory set name = normalized_name, address = normalized_address,
    updated_at = statement_timestamp() where slug = p_slug returning * into found;
  return jsonb_build_object('slug',found.slug,'name',found.name,'address',found.address,
    'source',found.source,'added_by_school',found.added_by_school);
end;
$$;

-- Removing hides the entry from new picks. Games that use it keep their name and link.
create or replace function public.delete_custom_opponent(p_slug text)
returns void language plpgsql security definer set search_path = '' as $$
declare found public.opponent_directory;
begin
  if not exists (select 1 from public.users u where u.email = shore_private.verified_staff_email()
    and u.role = 'site_admin') then
    raise exception 'Only site admins can remove saved schools.' using errcode = '42501';
  end if;
  select * into found from public.opponent_directory where slug = p_slug for update;
  if found.slug is null or found.source <> 'custom' then
    raise exception 'Only saved schools can be removed.' using errcode = '22023';
  end if;
  update public.opponent_directory set hidden_at = coalesce(hidden_at, statement_timestamp()),
    updated_at = statement_timestamp() where slug = p_slug;
end;
$$;

-- Merging a duplicate hides it and points it at the entry to keep, so saving that name again finds the kept entry.
create function public.merge_custom_opponent(p_slug text, p_into text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare duplicate public.opponent_directory; kept public.opponent_directory;
begin
  if not exists (select 1 from public.users u where u.email = shore_private.verified_staff_email()
    and u.role = 'site_admin') then
    raise exception 'Only site admins can merge saved schools.' using errcode = '42501';
  end if;
  select * into duplicate from public.opponent_directory where slug = p_slug for update;
  select * into kept from public.opponent_directory where slug = p_into;
  if duplicate.slug is null or duplicate.source <> 'custom' or duplicate.hidden_at is not null
    or kept.slug is null or kept.hidden_at is not null or kept.slug = duplicate.slug then
    raise exception 'Choose a listed saved school and a different listed school to keep.' using errcode = '22023';
  end if;
  update public.opponent_directory set merged_into = kept.slug, hidden_at = statement_timestamp(),
    updated_at = statement_timestamp() where slug = duplicate.slug;
  -- Anything merged into the duplicate earlier now points at the kept entry too.
  update public.opponent_directory set merged_into = kept.slug where merged_into = duplicate.slug;
  return jsonb_build_object('slug',kept.slug,'name',kept.name);
end;
$$;

revoke all on function public.save_custom_opponent(text,text,text), public.rename_custom_opponent(text,text,text),
  public.delete_custom_opponent(text), public.merge_custom_opponent(text,text) from public, anon, authenticated;
grant execute on function public.save_custom_opponent(text,text,text), public.rename_custom_opponent(text,text,text),
  public.delete_custom_opponent(text), public.merge_custom_opponent(text,text) to authenticated;
