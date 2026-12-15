-- Exercise scheduler-only access with fictional identities in a disposable database. Rolls back every row.
begin;
insert into auth.users(id,email,email_confirmed_at) values
 ('51000000-0000-4000-8000-000000000001','scheduler@qa.test',now()),
 ('51000000-0000-4000-8000-000000000002','other-scheduler@qa.test',now()),
 ('51000000-0000-4000-8000-000000000003','scheduler-admin@qa.test',now());
insert into public.users(email,name,role) values ('scheduler-admin@qa.test','QA admin','site_admin');
set local role authenticated;
set local request.jwt.claim.sub='51000000-0000-4000-8000-000000000003';
insert into public.conference_schedulers(email) values ('scheduler@qa.test'),('other-scheduler@qa.test');
set local role supabase_auth_admin;
do $$ begin
 if public.hook_require_staff_invitation('{"user":{"email":"scheduler@qa.test"}}') <> '{}'::jsonb
 or public.hook_require_staff_invitation('{"user":{"email":"uninvited@qa.test"}}') = '{}'::jsonb then raise exception 'Invitation lookup failed'; end if;
end $$;
set local role authenticated;
set local request.jwt.claim.sub='51000000-0000-4000-8000-000000000001';
do $$ declare draft jsonb; other_id uuid; begin
 if public.my_conference_scheduling() <> 'scheduler@qa.test' or shore_private.builder_access(null,true) then raise exception 'Wrong access'; end if;
 draft := public.save_schedule_build(null,null,'{"setup":{"roster":["marlboro","colts-neck"],"dates":["2030-09-10"],"year":2030,"meetings":1,"gender":"Girls","level":"Varsity","season":"Fall","sport":"Tennis","division":"QA"},"games":[{"id":1,"date":"2030-09-10","home":"marlboro","away":"colts-neck"}]}');
 other_id := (draft->>'id')::uuid;
 perform set_config('request.jwt.claim.sub','51000000-0000-4000-8000-000000000002',true);
 if exists(select from public.schedule_builds where id=other_id) then raise exception 'Another scheduler can read the draft'; end if;
 begin perform public.send_schedule_build(other_id,1); raise exception 'Another scheduler could send'; exception when insufficient_privilege then null; end;
 begin perform public.save_schedule_build(other_id,1,draft->'document'); raise exception 'Another scheduler could edit'; exception when serialization_failure then null; end;
 begin perform public.delete_schedule_build(other_id,1); raise exception 'Another scheduler could delete'; exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub','51000000-0000-4000-8000-000000000001',true);
 perform public.send_schedule_build(other_id,1);
 perform public.send_schedule_build(other_id,1);
 perform set_config('qa.schedule_build',other_id::text,true);
end $$;
reset role;
do $$ begin
 if (select count(*) from public.schedule_assignments where build_id=current_setting('qa.schedule_build')::uuid and posted_at is null and game_id is null)<>2 then raise exception 'Private delivery failed'; end if;
end $$;
set local role authenticated;
set local request.jwt.claim.sub='51000000-0000-4000-8000-000000000003';
delete from public.conference_schedulers where email='scheduler@qa.test';
set local request.jwt.claim.sub='51000000-0000-4000-8000-000000000001';
do $$ begin
 if public.my_conference_scheduling() is not null then raise exception 'Revocation failed'; end if;
 begin perform public.save_schedule_build(null,null,'{"setup":{},"games":[]}'); raise exception 'Revoked scheduler saved'; exception when insufficient_privilege then null; end;
end $$;
rollback;
