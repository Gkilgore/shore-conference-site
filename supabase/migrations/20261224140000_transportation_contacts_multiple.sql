-- Lets a school keep several transportation contacts. The saved contacts stay in place: this adds an id and the
-- date added to each, makes the id the key instead of the school, and stops one address being saved twice for a school.
-- Access is unchanged: the table's rule still lets only that school's AD and site admins read or change its contacts.
begin;

alter table public.school_transportation_contacts
  add column id uuid not null default gen_random_uuid(),
  add column created_at timestamptz not null default now();

alter table public.school_transportation_contacts
  drop constraint school_transportation_contacts_pkey,
  add constraint school_transportation_contacts_pkey primary key (id);

create unique index school_transportation_contacts_school_email
  on public.school_transportation_contacts (school_id, lower(email));

commit;
