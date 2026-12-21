-- Applied and permission-tested in project jrtcyihpdrcnhxgproyw on 2026-12-21 (recorded there as 20261221201013).
-- SCT Rules and Regulations PDFs: one sport's Shore Conference Tournament rules, uploaded by the conference office
-- (conference admins and site admins) from AD Resources → SCT Rules and Regulations (Alexa, December 21, 2026).
-- These are for staff only, not the public: only signed-in staff (any access in public.users) can read the list
-- and open the files, which sit in a private bucket and open through short-lived signed links.
-- A new upload replaces the old one on the sport's tile; every earlier upload is kept, so nothing is edited or
-- removed here. The newest row for a sport is the one shown.

-- Anyone with staff access: an AD, the conference office or a site admin.
create function shore_private.is_staff()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.users u where u.email = shore_private.verified_staff_email());
$$;
revoke all on function shore_private.is_staff() from public, anon, authenticated;
grant execute on function shore_private.is_staff() to authenticated;

create table public.sct_rule_documents (
  id uuid primary key default gen_random_uuid(),
  -- The sport as the Divisions page names it, made into an address word: 'boys-soccer', 'field-hockey'.
  sport text not null check (char_length(sport) <= 60 and sport ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  -- Where the PDF sits in the sct-rules bucket: the sport's folder, then a random name.
  file_path text not null unique check (file_path ~ '^[a-z0-9-]{1,60}/[0-9a-f-]{36}\.pdf$'
    and split_part(file_path, '/', 1) = sport),
  -- The name of the file as uploaded, offered again when it is downloaded.
  file_name text not null check (char_length(btrim(file_name)) between 1 and 160),
  added timestamptz not null default now(),
  -- Kept for the site admins. Other staff cannot read this column.
  uploaded_by text not null default shore_private.verified_staff_email()
);
create index sct_rule_documents_sport_added on public.sct_rule_documents (sport, added desc);

alter table public.sct_rule_documents enable row level security;
revoke all on public.sct_rule_documents from public, anon, authenticated;
grant select (id, sport, file_path, file_name, added) on public.sct_rule_documents to authenticated;
grant insert (sport, file_path, file_name) on public.sct_rule_documents to authenticated;

create policy "Staff read SCT rules" on public.sct_rule_documents
  for select to authenticated using (shore_private.is_staff());
create policy "Conference staff add SCT rules" on public.sct_rule_documents
  for insert to authenticated with check (shore_private.can_manage_documents());

-- The files. Private, PDF only, 10 MB each.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('sct-rules', 'sct-rules', false, 10485760, array['application/pdf']);

create policy "Staff read SCT rule files" on storage.objects
  for select to authenticated
  using (bucket_id = 'sct-rules' and shore_private.is_staff());
create policy "Conference staff upload SCT rule files" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'sct-rules' and shore_private.can_manage_documents()
    and name ~ '^[a-z0-9-]{1,60}/[0-9a-f-]{36}\.pdf$');
-- An upload whose listing then fails is cleared again by the uploader, so the office may remove its own stray files.
create policy "Conference staff remove SCT rule files" on storage.objects
  for delete to authenticated
  using (bucket_id = 'sct-rules' and shore_private.can_manage_documents()
    and not exists (select 1 from public.sct_rule_documents d where d.file_path = name));
