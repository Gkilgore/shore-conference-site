-- Run on a local test database after migrations. Check roles and constraints with temporary fixture records.
begin;
insert into auth.users(id,email,email_confirmed_at) values
  (gen_random_uuid(),'njlinks-admin@example.org',now()), (gen_random_uuid(),'njlinks-ad@example.org',now()),
  (gen_random_uuid(),'njlinks-office@example.org',now());
insert into public.users(email,name,role,school_id) values
  ('njlinks-admin@example.org','Test site admin','site_admin',null),
  ('njlinks-ad@example.org','Test AD','ad','colts-neck'),
  ('njlinks-office@example.org','Test office','conference_office',null);
select set_config('shore.test_admin', (select id::text from auth.users where email='njlinks-admin@example.org'),true);
select set_config('shore.test_ad', (select id::text from auth.users where email='njlinks-ad@example.org'),true);
select set_config('shore.test_office', (select id::text from auth.users where email='njlinks-office@example.org'),true);

set local role authenticated;
select set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('shore.test_admin'),'role','authenticated')::text,true);
insert into public.njcom_school_links(school_id,njcom_slug,verification_status,enabled)
  values ('colts-neck','fixture-school','verified',true)
  on conflict (school_id) do update set njcom_slug=excluded.njcom_slug;
insert into public.njcom_sport_links(sport_key,sport,gender,season,njcom_slug,verification_status,enabled)
  values ('test-coop','Fixture Hockey','Girls','Winter','fixture-sport','verified',true);
insert into public.njcom_school_sports(school_id,sport_key,academic_year_start,url_override)
  values ('colts-neck','test-coop',null,null), ('colts-neck','test-coop',2025,'https://highschoolsports.nj.com/school/coop/hockey/season/2025-2026');
do $$
declare bad text; old_revision uuid; changed integer;
begin
  select revision into old_revision from public.njcom_school_sports where sport_key='test-coop' and academic_year_start=2025;
  update public.njcom_school_sports set verification_status='verified', enabled=true where revision=old_revision;
  update public.njcom_school_sports set enabled=false where revision=old_revision;
  get diagnostics changed = row_count;
  if changed <> 0 then raise exception 'A stale save replaced a newer change'; end if;
  begin
    insert into public.njcom_school_sports(school_id,sport_key) values ('colts-neck','test-coop');
    raise exception 'Duplicate default row';
  exception when unique_violation then null; end;
  foreach bad in array array['http://highschoolsports.nj.com/school/wrong', 'https://example.org/school/fixture',
    'https://highschoolsports.nj.com:443/school/fixture','https://highschoolsports.nj.com/school/f%2fixture'] loop
    begin
      update public.njcom_school_links set homepage_override=bad where school_id='colts-neck';
      raise exception 'Accepted bad school URL';
    exception when check_violation then null; end;
  end loop;
  begin
    update public.njcom_school_sports set url_override='https://highschoolsports.nj.com/school/coop/hockey/season/2026-2027'
      where sport_key='test-coop' and academic_year_start=2025;
    raise exception 'Accepted a different season';
  exception when check_violation then null; end;
end;
$$;

-- The AD's own mapping, another school's mapping, and conference-wide settings all require a site admin.
do $$
declare actor text; school text;
begin
  foreach actor in array array[current_setting('shore.test_office'), current_setting('shore.test_ad')] loop
    perform set_config('request.jwt.claims',jsonb_build_object('sub',actor,'role','authenticated')::text,true);
    foreach school in array array['colts-neck','shore-regional'] loop
      begin
        insert into public.njcom_school_links(school_id) values(school);
        raise exception 'Unauthorized school insert';
      exception when insufficient_privilege then null; end;
    end loop;
    update public.njcom_school_links set enabled=false where school_id='colts-neck';
    if found then raise exception 'Unauthorized school edit'; end if;
    update public.njcom_sport_links set enabled=false where sport_key='test-coop';
    if found then raise exception 'Unauthorized sport edit'; end if;
    update public.njcom_school_sports set enabled=false where sport_key='test-coop';
    if found then raise exception 'Unauthorized offering edit'; end if;
  end loop;
end;
$$;
reset role;
set local role anon;
do $$
begin
  if (select count(*) from public.njcom_school_sports where sport_key='test-coop') <> 2 then
    raise exception 'Public cannot read tested settings'; end if;
  begin
    update public.njcom_sport_links set enabled=false;
    raise exception 'Public write allowed';
  exception when insufficient_privilege then null; end;
end;
$$;
rollback;
