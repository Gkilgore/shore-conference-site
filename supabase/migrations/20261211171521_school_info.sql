-- Applied to production (ShoreConfNJSite) on 2026-12-11 with Greg's approval, as version 20261211171521.
-- School info: the facts on a school page's School info tab. One row per school: a photo and its caption, the
-- school's address, and the athletic director's name, email and phone. All of it is public by design (the AD
-- chooses what to enter). The school's AD edits it, and conference and site admins can edit any school
-- (shore_private.can_manage_social, the same access as social media and live stream links). Saving posts at once.

create table public.school_info (
  school_id text primary key references public.schools(slug),
  address text check (address is null or char_length(address) <= 200),
  ad_name text check (ad_name is null or char_length(ad_name) <= 100),
  ad_email text check (ad_email is null or (char_length(ad_email) <= 120 and ad_email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$')),
  ad_phone text check (ad_phone is null or char_length(ad_phone) <= 30),
  caption text check (caption is null or char_length(caption) <= 200),
  -- A file in the school-photos bucket, inside the school's own folder (for example marlboro/photo-123.jpg).
  photo_path text check (photo_path is null or (photo_path like school_id || '/%' and char_length(photo_path) <= 200)),
  updated_at timestamptz not null default now()
);

alter table public.school_info enable row level security;
revoke all on public.school_info from public, anon, authenticated;
grant select on public.school_info to anon, authenticated;
grant insert (school_id, address, ad_name, ad_email, ad_phone, caption, photo_path) on public.school_info to authenticated;
-- A school's row is never moved to another school.
grant update (address, ad_name, ad_email, ad_phone, caption, photo_path, updated_at) on public.school_info to authenticated;
grant delete on public.school_info to authenticated;

create policy "Anyone reads school info" on public.school_info
  for select to anon, authenticated using (true);
create policy "Staff add school info" on public.school_info
  for insert to authenticated with check (shore_private.can_manage_social(school_id));
create policy "Staff edit school info" on public.school_info
  for update to authenticated
  using (shore_private.can_manage_social(school_id)) with check (shore_private.can_manage_social(school_id));
create policy "Staff remove school info" on public.school_info
  for delete to authenticated using (shore_private.can_manage_social(school_id));

-- Public school photos, one folder per school. SVG is not allowed because it can carry scripts.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('school-photos', 'school-photos', true, 3145728, array['image/jpeg', 'image/png', 'image/webp']);

create policy "Staff read own school photos" on storage.objects
  for select to authenticated
  using (bucket_id = 'school-photos' and shore_private.can_manage_social((storage.foldername(name))[1]));
create policy "Staff upload own school photos" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'school-photos' and shore_private.can_manage_social((storage.foldername(name))[1]));
create policy "Staff delete own school photos" on storage.objects
  for delete to authenticated
  using (bucket_id = 'school-photos' and shore_private.can_manage_social((storage.foldername(name))[1]));
