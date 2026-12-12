-- Tracks the creator of new builder saves and permits checked deletion of unfinished work only.
-- Pending production review. Existing saves keep an unknown creator and remain administrator-only.
alter table public.schedule_builds add column created_by_email text;
alter table public.schedule_builds alter column created_by_email set default shore_private.verified_staff_email();
create index schedule_builds_creator_updated on public.schedule_builds(created_by_email,updated_at desc);

create function shore_private.can_manage_saved_build(p_creator text)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.users u where u.email=shore_private.verified_staff_email()
    and (u.role in ('site_admin','conference_office') or (u.role='ad' and u.email=p_creator)));
$$;
revoke all on function shore_private.can_manage_saved_build(text) from public,anon;
grant execute on function shore_private.can_manage_saved_build(text) to authenticated;
alter policy builder_office_read on public.schedule_builds to authenticated
  using(shore_private.can_manage_saved_build(created_by_email));

create function shore_private.delete_schedule_build(p_id uuid,p_revision integer)
returns uuid language plpgsql security definer set search_path='' as $$
declare saved public.schedule_builds;
begin
  select * into saved from public.schedule_builds where id=p_id for update;
  if saved.id is null or not shore_private.can_manage_saved_build(saved.created_by_email) then
    raise exception 'This account cannot delete that saved schedule.' using errcode='42501';
  end if;
  if saved.revision is distinct from p_revision then
    raise exception 'This schedule changed. Refresh saved schedules before deleting.' using errcode='40001';
  end if;
  if saved.state<>'draft' or exists(select 1 from public.schedule_assignments where build_id=saved.id) then
    raise exception 'This schedule has been sent. Its delivery record is needed by the school assignments and conference calendar.' using errcode='22023';
  end if;
  delete from public.schedule_builds where id=saved.id;
  return saved.id;
end;
$$;
revoke all on function shore_private.delete_schedule_build(uuid,integer) from public,anon;
grant execute on function shore_private.delete_schedule_build(uuid,integer) to authenticated;
create function public.delete_schedule_build(p_id uuid,p_revision integer)
returns uuid language sql set search_path='' as $$ select shore_private.delete_schedule_build(p_id,p_revision); $$;
revoke all on function public.delete_schedule_build(uuid,integer) from public,anon;
grant execute on function public.delete_schedule_build(uuid,integer) to authenticated;
