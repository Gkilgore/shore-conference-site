-- Applied to production (ShoreConfNJSite) on 2026-12-11 with Greg's approval, as version 20261211171754.
-- The school office's main phone number, shown with the address on the School info tab.
alter table public.school_info
  add column school_phone text check (school_phone is null or char_length(school_phone) <= 30);
grant insert (school_phone) on public.school_info to authenticated;
grant update (school_phone) on public.school_info to authenticated;
