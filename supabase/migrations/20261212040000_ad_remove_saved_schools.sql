-- An AD can remove a saved school their own school added (Greg, December 11, 2026), from School settings. Site
-- admins can still remove any. Removing hides the school from every AD's search; games keep its name and link.
create or replace function public.delete_custom_opponent(p_slug text)
returns void language plpgsql security definer set search_path = '' as $$
declare found public.opponent_directory;
begin
  select * into found from public.opponent_directory where slug = p_slug for update;
  if found.slug is null or found.source <> 'custom' then
    raise exception 'Only saved schools can be removed.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.users u where u.email = shore_private.verified_staff_email()
    and (u.role = 'site_admin' or (u.role = 'ad' and u.school_id = found.added_by_school))) then
    raise exception 'Only the school that added it or a site admin can remove a saved school.' using errcode = '42501';
  end if;
  update public.opponent_directory set hidden_at = coalesce(hidden_at, statement_timestamp()),
    updated_at = statement_timestamp() where slug = p_slug;
end;
$$;
revoke all on function public.delete_custom_opponent(text) from public, anon, authenticated;
grant execute on function public.delete_custom_opponent(text) to authenticated;
