-- Hosted checks for 20261212192324_admin_list_cleanup (conference office joins site admins in list cleanup).
-- Run ONLY on ShoreConfNJ-Test (jqjkunlfuvfalsgwmyof) after the migration is installed, in the dashboard SQL editor.
-- Uses that project's fictional @qa.test accounts. It always ends with a CHECKS error that reports the results;
-- raising it rolls back every change, so nothing is left behind. Never run it against production.
do $chk$
declare
  r jsonb := '[]';
  u_office text := 'c120ecd4-cd64-4ec2-ac94-5ffdff9b7d73'; u_admin text := '8e42ae90-8e94-4190-b190-cfc9ed43e717';
  u_marl text := 'a1f2c252-e4c8-4ced-9e77-db19cc998d27'; u_cn text := 'd07920cb-be1c-45fc-ba03-381c52d44b92';
  n int; v uuid; v2 uuid; a text; p text; c text; x int; y int;
begin
  execute 'set local role authenticated';

  -- ---------- venues ----------
  perform set_config('request.jwt.claims', jsonb_build_object('sub', u_marl, 'role', 'authenticated')::text, true);
  insert into public.school_venues(school_id, name) values ('marlboro', 'QA Cleanup Gym') returning id into v;
  r := r || jsonb_build_object('t', 'AD adds own venue', 'ok', v is not null);
  begin
    insert into public.school_venues(school_id, name) values ('colts-neck', 'QA Not Mine');
    r := r || jsonb_build_object('t', 'AD adds another school''s venue: denied', 'ok', false);
  exception when others then r := r || jsonb_build_object('t', 'AD adds another school''s venue: denied', 'ok', sqlstate = '42501'); end;

  perform set_config('request.jwt.claims', jsonb_build_object('sub', u_cn, 'role', 'authenticated')::text, true);
  update public.school_venues set name = 'QA Other' where id = v; get diagnostics n = row_count;
  r := r || jsonb_build_object('t', 'other AD edits it: no rows', 'ok', n = 0);
  delete from public.school_venues where id = v; get diagnostics n = row_count;
  r := r || jsonb_build_object('t', 'other AD deletes it: no rows', 'ok', n = 0);

  perform set_config('request.jwt.claims', jsonb_build_object('sub', u_office, 'role', 'authenticated')::text, true);
  update public.school_venues set name = 'QA Cleanup Gym 2', address = 'QA Rd', needs_bus = true where id = v;
  get diagnostics n = row_count;
  r := r || jsonb_build_object('t', 'office edits a school''s venue', 'ok', n = 1);
  insert into public.school_venues(school_id, name) values ('colts-neck', 'QA Office Field') returning id into v2;
  r := r || jsonb_build_object('t', 'office adds a venue for a school', 'ok', v2 is not null);
  delete from public.school_venues where id = v; get diagnostics n = row_count;
  r := r || jsonb_build_object('t', 'office deletes a school''s venue', 'ok', n = 1);

  perform set_config('request.jwt.claims', jsonb_build_object('sub', u_cn, 'role', 'authenticated')::text, true);
  delete from public.school_venues where id = v2; get diagnostics n = row_count;
  r := r || jsonb_build_object('t', 'AD still deletes own school''s venue', 'ok', n = 1);

  perform set_config('request.jwt.claims', jsonb_build_object('sub', u_admin, 'role', 'authenticated')::text, true);
  insert into public.school_venues(school_id, name) values ('marlboro', 'QA Admin Court') returning id into v;
  delete from public.school_venues where id = v; get diagnostics n = row_count;
  r := r || jsonb_build_object('t', 'site admin adds and deletes any venue', 'ok', n = 1);

  -- ---------- saved schools ----------
  perform set_config('request.jwt.claims', jsonb_build_object('sub', u_marl, 'role', 'authenticated')::text, true);
  a := public.save_custom_opponent('marlboro', 'QA Cleanup Academy', null)->>'slug';
  p := public.save_custom_opponent('marlboro', 'QA Cleanup Prep', null)->>'slug';
  c := public.save_custom_opponent('marlboro', 'QA Cleanup Charter', null)->>'slug';
  r := r || jsonb_build_object('t', 'AD saves three fictional schools', 'ok', a is not null and p is not null and c is not null);
  begin
    perform public.rename_custom_opponent(a, 'QA Renamed', null);
    r := r || jsonb_build_object('t', 'AD rename: denied', 'ok', false);
  exception when others then r := r || jsonb_build_object('t', 'AD rename: denied', 'ok', sqlstate = '42501'); end;

  perform set_config('request.jwt.claims', jsonb_build_object('sub', u_cn, 'role', 'authenticated')::text, true);
  begin
    perform public.delete_custom_opponent(a);
    r := r || jsonb_build_object('t', 'other AD remove: denied', 'ok', false);
  exception when others then r := r || jsonb_build_object('t', 'other AD remove: denied', 'ok', sqlstate = '42501'); end;
  begin
    perform public.merge_custom_opponent(p, a);
    r := r || jsonb_build_object('t', 'AD merge: denied', 'ok', false);
  exception when others then r := r || jsonb_build_object('t', 'AD merge: denied', 'ok', sqlstate = '42501'); end;

  perform set_config('request.jwt.claims', jsonb_build_object('sub', u_office, 'role', 'authenticated')::text, true);
  r := r || jsonb_build_object('t', 'office renames', 'ok',
    public.rename_custom_opponent(a, 'QA Cleanup Academy East', 'QA Ave')->>'name' = 'QA Cleanup Academy East');
  r := r || jsonb_build_object('t', 'office merges a duplicate', 'ok', public.merge_custom_opponent(p, a)->>'slug' = a);
  r := r || jsonb_build_object('t', 'merged duplicate hidden and pointed at the kept school', 'ok',
    (select hidden_at is not null and merged_into = a from public.opponent_directory where slug = p));
  perform public.delete_custom_opponent(a);
  r := r || jsonb_build_object('t', 'office removes', 'ok',
    (select hidden_at is not null from public.opponent_directory where slug = a));

  perform set_config('request.jwt.claims', jsonb_build_object('sub', u_admin, 'role', 'authenticated')::text, true);
  r := r || jsonb_build_object('t', 'site admin renames', 'ok',
    public.rename_custom_opponent(c, 'QA Cleanup Charter School', null)->>'name' = 'QA Cleanup Charter School');

  perform set_config('request.jwt.claims', jsonb_build_object('sub', u_marl, 'role', 'authenticated')::text, true);
  perform public.delete_custom_opponent(c);
  r := r || jsonb_build_object('t', 'adding AD still removes own', 'ok',
    (select hidden_at is not null from public.opponent_directory where slug = c));

  -- ---------- anonymous visitors ----------
  execute 'set local role anon';
  perform set_config('request.jwt.claims', '', true);
  begin
    insert into public.school_venues(school_id, name) values ('marlboro', 'QA Anon');
    r := r || jsonb_build_object('t', 'anon adds venue: denied', 'ok', false);
  exception when others then r := r || jsonb_build_object('t', 'anon adds venue: denied', 'ok', sqlstate = '42501'); end;
  begin
    perform public.delete_custom_opponent(c);
    r := r || jsonb_build_object('t', 'anon remove: denied', 'ok', false);
  exception when others then r := r || jsonb_build_object('t', 'anon remove: denied', 'ok', sqlstate = '42501'); end;
  execute 'reset role';

  select count(*) into x from jsonb_array_elements(r) e where (e->>'ok')::boolean;
  select count(*) into y from jsonb_array_elements(r) e;
  raise exception 'CHECKS % of % passed | failed: %', x, y,
    coalesce((select jsonb_agg(e) from jsonb_array_elements(r) e where not (e->>'ok')::boolean), '[]');
end $chk$;
