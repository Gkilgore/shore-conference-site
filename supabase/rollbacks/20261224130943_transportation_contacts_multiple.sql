-- Undoes 20261224130943_transportation_contacts_multiple.sql: back to one contact per school. It stops without changing
-- anything if a school has more than one contact, so none is lost. Run only with Greg's approval, then record it.
begin;

do $$
begin
  if exists (select 1 from public.school_transportation_contacts group by school_id having count(*) > 1) then
    raise exception 'A school has several contacts. Choose which one to keep before undoing this.';
  end if;
end;
$$;

drop index public.school_transportation_contacts_school_email;
alter table public.school_transportation_contacts
  drop constraint school_transportation_contacts_pkey,
  drop column id,
  drop column created_at,
  add constraint school_transportation_contacts_pkey primary key (school_id);

commit;
