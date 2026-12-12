-- The conference office joins site admins in cleaning up the shared lists (Greg, December 12, 2026): every school's
-- venues and the saved schools ADs add while entering games. Staff use the Venues and Saved schools tabs.
-- Changes apply to new picks only: games keep the venue name, school name and link they were saved with.
-- ADs keep their current rights: their own school's venues, and removing saved schools their school added.

-- Venues: the office may now add, edit and remove any school's venues, like a site admin.
drop policy "Add own school venues" on public.school_venues;
drop policy "Edit own school venues" on public.school_venues;
drop policy "Remove own school venues" on public.school_venues;
create policy "Add own school venues" on public.school_venues
  for insert to authenticated with check (shore_private.can_manage_schedule(school_id, true));
create policy "Edit own school venues" on public.school_venues
  for update to authenticated
  using (shore_private.can_manage_schedule(school_id, true))
  with check (shore_private.can_manage_schedule(school_id, true));
create policy "Remove own school venues" on public.school_venues
  for delete to authenticated using (shore_private.can_manage_schedule(school_id, true));

-- Saved schools: the office may now rename, merge and remove, like a site admin.
create or replace function public.rename_custom_opponent(p_slug text, p_name text, p_address text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare found public.opponent_directory;
  normalized_name text := regexp_replace(btrim(coalesce(p_name,'')), '[[:space:]]+', ' ', 'g');
  normalized_address text := nullif(btrim(p_address),'');
begin
  if not shore_private.builder_access(null, true) then
    raise exception 'Only the conference office or a site admin can change saved schools.' using errcode = '42501';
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
  select * into found from public.opponent_directory where slug = p_slug for update;
  if found.slug is null or found.source <> 'custom' then
    raise exception 'Only saved schools can be removed.' using errcode = '22023';
  end if;
  if not shore_private.builder_access(null, true) and not exists (select 1 from public.users u
    where u.email = shore_private.verified_staff_email() and u.role = 'ad' and u.school_id = found.added_by_school) then
    raise exception 'Only the school that added it, the conference office or a site admin can remove a saved school.'
      using errcode = '42501';
  end if;
  update public.opponent_directory set hidden_at = coalesce(hidden_at, statement_timestamp()),
    updated_at = statement_timestamp() where slug = p_slug;
end;
$$;

-- Merging a duplicate hides it and points it at the entry to keep, so saving that name again finds the kept entry.
create or replace function public.merge_custom_opponent(p_slug text, p_into text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare duplicate public.opponent_directory; kept public.opponent_directory;
begin
  if not shore_private.builder_access(null, true) then
    raise exception 'Only the conference office or a site admin can merge saved schools.' using errcode = '42501';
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

revoke all on function public.rename_custom_opponent(text,text,text), public.delete_custom_opponent(text),
  public.merge_custom_opponent(text,text) from public, anon, authenticated;
grant execute on function public.rename_custom_opponent(text,text,text), public.delete_custom_opponent(text),
  public.merge_custom_opponent(text,text) to authenticated;
