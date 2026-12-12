-- Hosted checks for 20261212202531_builder_send_rules. Run ONLY on ShoreConfNJ-Test (jqjkunlfuvfalsgwmyof) after the
-- migration is installed. Uses the fictional @qa.test office account and fictional 2031 dates. It always ends with a
-- CHECKS error that reports the results; raising it rolls back every change. Never run it against production.
do $chk$
declare
  r jsonb := '[]'; u_office uuid := 'c120ecd4-cd64-4ec2-ac94-5ffdff9b7d73';
  three jsonb; two jsonb; b uuid; refused uuid[] := '{}'; v record;
begin
  perform set_config('request.jwt.claims',jsonb_build_object('sub',u_office,'role','authenticated')::text,true);
  execute 'set local role authenticated';
  -- Three meetings per pair, hosts split 2-1, no school with more than two straight home or away games.
  three := '{"nextId":10,"setup":{"sport":"Tennis","gender":"Girls","level":"Varsity","season":"Fall","year":2031,"division":"QA Send Rules",
    "meetings":3,"maxStreak":2,"blackouts":[{"date":"2031-10-10","note":"QA closure"}],"roster":["colts-neck","marlboro","shore-regional"],
    "dates":["2031-10-01","2031-10-02","2031-10-03","2031-10-04","2031-10-05","2031-10-06","2031-10-07","2031-10-08","2031-10-09","2031-10-10"]},
    "games":[{"id":1,"date":"2031-10-01","home":"colts-neck","away":"marlboro"},{"id":2,"date":"2031-10-02","home":"shore-regional","away":"colts-neck"},
    {"id":3,"date":"2031-10-03","home":"marlboro","away":"shore-regional"},{"id":4,"date":"2031-10-04","home":"marlboro","away":"colts-neck"},
    {"id":5,"date":"2031-10-05","home":"colts-neck","away":"shore-regional"},{"id":6,"date":"2031-10-06","home":"shore-regional","away":"marlboro"},
    {"id":7,"date":"2031-10-07","home":"colts-neck","away":"marlboro","locked":true,"pinned":true},
    {"id":8,"date":"2031-10-08","home":"shore-regional","away":"colts-neck"},{"id":9,"date":"2031-10-09","home":"marlboro","away":"shore-regional"}]}';
  -- An earlier-builder two-meeting master with no streak or blackout settings.
  two := '{"nextId":7,"setup":{"sport":"Tennis","gender":"Girls","level":"Varsity","season":"Fall","year":2031,"division":"QA Send Rules",
    "meetings":2,"roster":["colts-neck","marlboro","shore-regional"],
    "dates":["2031-11-01","2031-11-02","2031-11-03","2031-11-04","2031-11-05","2031-11-06"]},
    "games":[{"id":1,"date":"2031-11-01","home":"colts-neck","away":"marlboro"},{"id":2,"date":"2031-11-02","home":"shore-regional","away":"colts-neck"},
    {"id":3,"date":"2031-11-03","home":"marlboro","away":"shore-regional"},{"id":4,"date":"2031-11-04","home":"marlboro","away":"colts-neck"},
    {"id":5,"date":"2031-11-05","home":"colts-neck","away":"shore-regional"},{"id":6,"date":"2031-11-06","home":"shore-regional","away":"marlboro"}]}';
  for v in select * from (values
    ('streak over the limit', jsonb_set(three,'{setup,maxStreak}','1'), 'consecutive home or away games'),
    ('game on a blackout date', jsonb_set(three,'{setup,blackouts}','[{"date":"2031-10-05"}]'), 'blackout date'),
    ('each pair hosted 3-0', jsonb_set(three,'{games}','[
      {"id":1,"date":"2031-10-01","home":"colts-neck","away":"marlboro"},{"id":2,"date":"2031-10-02","home":"shore-regional","away":"colts-neck"},
      {"id":3,"date":"2031-10-03","home":"marlboro","away":"shore-regional"},{"id":4,"date":"2031-10-04","home":"colts-neck","away":"marlboro"},
      {"id":5,"date":"2031-10-05","home":"shore-regional","away":"colts-neck"},{"id":6,"date":"2031-10-06","home":"marlboro","away":"shore-regional"},
      {"id":7,"date":"2031-10-07","home":"colts-neck","away":"marlboro"},{"id":8,"date":"2031-10-08","home":"shore-regional","away":"colts-neck"},
      {"id":9,"date":"2031-10-09","home":"marlboro","away":"shore-regional"}]'), 'home/away balance'),
    ('two meetings at one school', jsonb_set(two,'{games}','[
      {"id":1,"date":"2031-11-01","home":"colts-neck","away":"marlboro"},{"id":2,"date":"2031-11-02","home":"shore-regional","away":"colts-neck"},
      {"id":3,"date":"2031-11-03","home":"marlboro","away":"shore-regional"},{"id":4,"date":"2031-11-04","home":"colts-neck","away":"marlboro"},
      {"id":5,"date":"2031-11-05","home":"shore-regional","away":"colts-neck"},{"id":6,"date":"2031-11-06","home":"marlboro","away":"shore-regional"}]'), 'home/away balance'),
    ('streak limit given as text', jsonb_set(three,'{setup,maxStreak}','"2"'), '^Check the home/away streak limit'),
    ('blackouts not a list', jsonb_set(three,'{setup,blackouts}','{"date":"2031-10-05"}'), '^Check the blackout dates'),
    ('181 games per opponent', jsonb_set(three,'{setup,meetings}','181'), '^Complete the team')
  ) t(label, doc, pattern) loop
    b := (public.save_schedule_build(null,null,v.doc)->>'id')::uuid;
    refused := refused || b;
    begin
      perform public.send_schedule_build(b,1);
      r := r || jsonb_build_object('t',v.label,'ok',false,'got','sent');
    exception when others then
      r := r || jsonb_build_object('t',v.label,'ok',sqlstate='22023' and sqlerrm ~ v.pattern,'got',sqlerrm);
    end;
  end loop;
  r := r || jsonb_build_object('t','refused masters stay drafts','ok',
    (select count(*)=7 from public.schedule_builds where id=any(refused) and state='draft'));
  b := (public.save_schedule_build(null,null,three)->>'id')::uuid;
  perform public.send_schedule_build(b,1);
  r := r || jsonb_build_object('t','three meetings, limit 2, unused blackout: sent','ok',(select state='sent' from public.schedule_builds where id=b));
  b := (public.save_schedule_build(null,null,two)->>'id')::uuid;
  perform public.send_schedule_build(b,1);
  r := r || jsonb_build_object('t','earlier two-meeting master: sent','ok',(select state='sent' from public.schedule_builds where id=b));
  raise exception 'CHECKS %', r;
end $chk$;
