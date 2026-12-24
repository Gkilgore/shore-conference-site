-- Test several transportation contacts per school and school isolation with fictional identities; roll back every fixture.
begin;
do $$
declare actor uuid := gen_random_uuid();
begin
  delete from public.school_transportation_contacts where school_id in ('marlboro','colts-neck');
  insert into auth.users(id,email,email_confirmed_at) values(actor,'contacts-check@example.org',now());
  insert into public.users(email,name,role,school_id) values('contacts-check@example.org','Contacts test','ad','marlboro');
  insert into public.school_transportation_contacts(school_id,email) values('colts-neck','other@example.org');
  perform set_config('request.jwt.claims',jsonb_build_object('sub',actor,'role','authenticated')::text,true);
end;
$$;
set local role authenticated;
do $$
declare first_id uuid; affected integer; rejected boolean;
begin
  insert into public.school_transportation_contacts(school_id,email) values('marlboro','first@example.org') returning id into first_id;
  insert into public.school_transportation_contacts(school_id,email) values('marlboro','second@example.org');
  if (select count(*) from public.school_transportation_contacts) <> 2 then
    raise exception 'The AD should see exactly the two contacts of their own school'; end if;
  rejected := false;
  begin
    insert into public.school_transportation_contacts(school_id,email) values('marlboro','FIRST@example.org');
  exception when unique_violation then rejected := true; end;
  if not rejected then raise exception 'Duplicate contact accepted'; end if;
  rejected := false;
  begin
    insert into public.school_transportation_contacts(school_id,email) values('marlboro','not an address');
  exception when check_violation then rejected := true; end;
  if not rejected then raise exception 'Invalid address accepted'; end if;
  rejected := false;
  begin
    insert into public.school_transportation_contacts(school_id,email) values('colts-neck','intruder@example.org');
  exception when insufficient_privilege then rejected := true; end;
  if not rejected then raise exception 'Other-school insert allowed'; end if;
  delete from public.school_transportation_contacts where school_id='colts-neck';
  get diagnostics affected = row_count;
  if affected <> 0 then raise exception 'Other-school deletion allowed'; end if;
  delete from public.school_transportation_contacts where id=first_id;
  if (select string_agg(email,',') from public.school_transportation_contacts) is distinct from 'second@example.org' then
    raise exception 'Removing one contact must leave the other'; end if;
end;
$$;
reset role;
do $$
begin
  if not exists(select 1 from public.school_transportation_contacts where school_id='colts-neck' and email='other@example.org') then
    raise exception 'The other school lost its contact'; end if;
end;
$$;
set local role anon;
do $$
declare rejected boolean := false;
begin
  begin
    perform 1 from public.school_transportation_contacts;
  exception when insufficient_privilege then rejected := true; end;
  if not rejected then raise exception 'Signed-out visitors can read contacts'; end if;
end;
$$;
rollback;
