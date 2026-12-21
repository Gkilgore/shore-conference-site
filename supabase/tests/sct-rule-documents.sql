-- Test who can read and add SCT rules PDFs, with fictional identities; roll back every fixture.
begin;
do $$
declare office uuid := gen_random_uuid(); ad uuid := gen_random_uuid(); stranger uuid := gen_random_uuid();
begin
  insert into auth.users(id,email,email_confirmed_at) values(office,'sct-office@example.org',now()),
    (ad,'sct-ad@example.org',now()),(stranger,'sct-stranger@example.org',now());
  insert into public.users(email,name,role,school_id) values('sct-office@example.org','SCT office','conference_office',null),
    ('sct-ad@example.org','SCT AD','ad','marlboro');
  perform set_config('shore.sct_office',office::text,true);
  perform set_config('shore.sct_ad',ad::text,true);
  perform set_config('shore.sct_stranger',stranger::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',office,'role','authenticated')::text,true);
end;
$$;

-- A conference admin uploads a file and lists it; a newer upload for the same sport is kept beside it.
set local role authenticated;
do $$
declare doc uuid; rejected boolean;
begin
  insert into storage.objects(bucket_id,name) values('sct-rules','boys-soccer/11111111-1111-4111-8111-111111111111.pdf');
  insert into public.sct_rule_documents(sport,file_path,file_name)
    values('boys-soccer','boys-soccer/11111111-1111-4111-8111-111111111111.pdf','2026 SCT Soccer Rules.pdf') returning id into doc;
  insert into public.sct_rule_documents(sport,file_path,file_name)
    values('boys-soccer','boys-soccer/22222222-2222-4222-8222-222222222222.pdf','2027 SCT Soccer Rules.pdf');
  if (select count(*) from public.sct_rule_documents where sport='boys-soccer') <> 2 then raise exception 'History not kept'; end if;
  rejected := false;
  begin insert into public.sct_rule_documents(sport,file_path,file_name)
    values('boys-soccer','girls-soccer/33333333-3333-4333-8333-333333333333.pdf','Wrong folder.pdf');
  exception when check_violation then rejected := true; end;
  if not rejected then raise exception 'File outside its sport folder accepted'; end if;
  rejected := false;
  begin insert into public.sct_rule_documents(sport,file_path,file_name)
    values('Boys Soccer','Boys Soccer/44444444-4444-4444-8444-444444444444.pdf','Bad sport.pdf');
  exception when check_violation then rejected := true; end;
  if not rejected then raise exception 'Bad sport name accepted'; end if;
  rejected := false;
  begin insert into storage.objects(bucket_id,name) values('sct-rules','boys-soccer/../secret.pdf');
  exception when insufficient_privilege then rejected := true; end;
  if not rejected then raise exception 'Badly named file accepted'; end if;
  perform set_config('shore.sct_doc',doc::text,true);
end;
$$;

-- An AD reads the list and the file but cannot add a file or a row, or read who uploaded.
reset role;
select set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('shore.sct_ad'),'role','authenticated')::text,true);
set local role authenticated;
do $$
declare rejected boolean;
begin
  if not exists(select 1 from public.sct_rule_documents where id=current_setting('shore.sct_doc')::uuid) then
    raise exception 'AD cannot read SCT rules'; end if;
  if not exists(select 1 from storage.objects where bucket_id='sct-rules') then raise exception 'AD cannot read the file'; end if;
  rejected := false;
  begin insert into public.sct_rule_documents(sport,file_path,file_name)
    values('baseball','baseball/55555555-5555-4555-8555-555555555555.pdf','AD upload.pdf');
  exception when insufficient_privilege then rejected := true; end;
  if not rejected then raise exception 'AD added SCT rules'; end if;
  rejected := false;
  begin insert into storage.objects(bucket_id,name) values('sct-rules','baseball/55555555-5555-4555-8555-555555555555.pdf');
  exception when insufficient_privilege then rejected := true; end;
  if not rejected then raise exception 'AD uploaded a file'; end if;
  rejected := false;
  begin perform uploaded_by from public.sct_rule_documents limit 1;
  exception when insufficient_privilege then rejected := true; end;
  if not rejected then raise exception 'AD can read uploader emails'; end if;
end;
$$;

-- Someone signed in without staff access sees nothing.
reset role;
select set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('shore.sct_stranger'),'role','authenticated')::text,true);
set local role authenticated;
do $$
begin
  if exists(select 1 from public.sct_rule_documents) then raise exception 'Non-staff can read SCT rules'; end if;
  if exists(select 1 from storage.objects where bucket_id='sct-rules') then raise exception 'Non-staff can read the file'; end if;
end;
$$;

-- The public cannot read the list at all.
reset role;
set local role anon;
do $$
declare rejected boolean := false;
begin
  begin perform 1 from public.sct_rule_documents limit 1;
  exception when insufficient_privilege then rejected := true; end;
  if not rejected then raise exception 'Public can read SCT rules'; end if;
end;
$$;
reset role;
rollback;
