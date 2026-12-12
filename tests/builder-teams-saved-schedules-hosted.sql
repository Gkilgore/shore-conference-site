-- Hosted checks for 20261212131825_builder_school_teams + 20261212135116_saved_schedule_management.
-- Run ONLY on ShoreConfNJ-Test (jqjkunlfuvfalsgwmyof) after both migrations are installed, in the dashboard SQL editor.
-- Uses that project's fictional @qa.test accounts. It always ends with a REHEARSAL error that reports the results;
-- raising it rolls back every change, so nothing is left behind. Never run it against production.
do $chk$
declare
  r jsonb := '[]'; obs jsonb := '{}';
  u_office uuid := 'c120ecd4-cd64-4ec2-ac94-5ffdff9b7d73'; u_admin uuid := '8e42ae90-8e94-4190-b190-cfc9ed43e717';
  u_marl uuid := 'a1f2c252-e4c8-4ced-9e77-db19cc998d27'; u_cn uuid := 'd07920cb-be1c-45fc-ba03-381c52d44b92';
  t_marl_soccer uuid; t_marl_bb1 uuid; t_marl_bb2 uuid; t_cn_track uuid; t_marl_tennis uuid; t_cn_soccer uuid; t_sr_soccer uuid; t_marl_tf uuid; t_cn_tf uuid; be uuid;
  n_teams int; n_games int; n_marl int; n_pub int; n_assign int; n_ts int; n_builds_before int; legacy_null int;
  b jsonb; b2 jsonb; ba uuid; bb uuid; bc uuid; bd uuid; m1 uuid; m2 uuid; m3 uuid; mx uuid; rev int;
  a record; res jsonb; g uuid; g2 uuid; x int; y int; s text; doc jsonb; ok boolean;
begin
  -- ---------- fixtures (as owner, no claims) ----------
  perform set_config('request.jwt.claims','',true);
  select count(*) into n_builds_before from public.schedule_builds;
  select count(*) into legacy_null from public.schedule_builds where created_by_email is null;
  r := r || jsonb_build_object('t','existing saves keep unknown creator','ok',legacy_null=n_builds_before,'n',n_builds_before);
  insert into public.teams(school_id,sport,gender,level,season) values('marlboro','Boys Soccer','Boys','Varsity','Fall') returning id into t_marl_soccer;
  insert into public.teams(school_id,sport,gender,level,season) values('marlboro','Basketball','Boys','Varsity','Winter') returning id into t_marl_bb1;
  insert into public.teams(school_id,sport,gender,level,season) values('marlboro','Boys Basketball','Boys','Varsity','Winter') returning id into t_marl_bb2;
  insert into public.teams(school_id,sport,gender,level,season) values('colts-neck','Winter Track','Girls','Varsity','Winter') returning id into t_cn_track;
  insert into public.teams(school_id,sport,gender,level,season) values('marlboro','Winter Track and Field','Coed','Varsity','Winter') returning id into t_marl_tf;
  insert into public.teams(school_id,sport,gender,level,season) values('colts-neck','Coed Winter Track & Field','Coed','Varsity','Winter') returning id into t_cn_tf;
  select id into t_marl_tennis from public.teams where school_id='marlboro' and sport='Tennis' and gender='Girls' and level='Varsity';
  select count(*) into n_teams from public.teams; select count(*) into n_games from public.games;
  select count(*) into n_marl from public.games where school_id='marlboro';
  select count(*) into n_pub from public.published_games; select count(*) into n_assign from public.schedule_assignments;
  select count(*) into n_ts from public.team_seasons;

  -- ---------- office: save + send (migration 1) ----------
  perform set_config('request.jwt.claims',jsonb_build_object('sub',u_office,'role','authenticated')::text,true);
  execute 'set local role authenticated';
  b := public.save_schedule_build(null,null,jsonb_build_object('setup',jsonb_build_object(
    'sport','Soccer','gender','Boys','level','Varsity','season','Fall','year',2027,'division','QA A','meetings',1,
    'roster',jsonb_build_array('colts-neck','marlboro','shore-regional'),
    'dates',jsonb_build_array('2027-09-14','2027-09-16','2027-09-18'),'created_by_email','marlboro-ad@qa.test'),
    'games',jsonb_build_array(
      jsonb_build_object('id',1,'date','2027-09-14','home','marlboro','away','colts-neck'),
      jsonb_build_object('id',2,'date','2027-09-16','home','colts-neck','away','shore-regional'),
      jsonb_build_object('id',3,'date','2027-09-18','home','shore-regional','away','marlboro'))));
  ba := (b->>'id')::uuid;
  r := r || jsonb_build_object('t','new save records verified creator (forged document field ignored)','ok',b->>'created_by_email'='office@qa.test','got',b->>'created_by_email');
  b := public.save_schedule_build(ba,1,(b->'document'));
  r := r || jsonb_build_object('t','resave keeps creator and bumps revision','ok',b->>'created_by_email'='office@qa.test' and (b->>'revision')::int=2);
  b := public.send_schedule_build(ba,2);
  b2 := public.send_schedule_build(ba,2);
  r := r || jsonb_build_object('t','retried send returns original receipt','ok',b2->>'sent_at'=b->>'sent_at' and b->>'state'='sent');
  begin perform public.send_schedule_build(ba,1); r := r || jsonb_build_object('t','stale send rejected','ok',false);
  exception when others then r := r || jsonb_build_object('t','stale send rejected','ok',sqlstate='40001','state',sqlstate); end;
  -- year handling: winter dates span the new year
  b := public.save_schedule_build(null,null,jsonb_build_object('setup',jsonb_build_object(
    'sport','Track','gender','Girls','level','Varsity','season','Winter','year',2027,'division','QA B','meetings',2,
    'roster',jsonb_build_array('colts-neck','marlboro'),'dates',jsonb_build_array('2027-12-20','2028-01-10')),
    'games',jsonb_build_array(
      jsonb_build_object('id',1,'date','2027-12-20','home','colts-neck','away','marlboro'),
      jsonb_build_object('id',2,'date','2028-01-10','home','marlboro','away','colts-neck'))));
  bb := (b->>'id')::uuid; perform public.send_schedule_build(bb,1);
  b := public.save_schedule_build(null,null,jsonb_build_object('setup',jsonb_build_object(
    'sport','Track','gender','Coed','level','Varsity','season','Winter','year',2027,'division','QA E','meetings',1,
    'roster',jsonb_build_array('colts-neck','marlboro'),'dates',jsonb_build_array('2027-12-22')),
    'games',jsonb_build_array(jsonb_build_object('id',1,'date','2027-12-22','home','marlboro','away','colts-neck'))));
  be := (b->>'id')::uuid; perform public.send_schedule_build(be,1);
  -- ambiguous team: Marlboro has 'Basketball' and 'Boys Basketball'
  b := public.save_schedule_build(null,null,jsonb_build_object('setup',jsonb_build_object(
    'sport','Basketball','gender','Boys','level','Varsity','season','Winter','year',2027,'division','QA C','meetings',1,
    'roster',jsonb_build_array('colts-neck','marlboro'),'dates',jsonb_build_array('2027-12-15')),
    'games',jsonb_build_array(jsonb_build_object('id',1,'date','2027-12-15','home','colts-neck','away','marlboro'))));
  bc := (b->>'id')::uuid;
  begin perform public.send_schedule_build(bc,1); r := r || jsonb_build_object('t','ambiguous team stops send','ok',false);
  exception when others then r := r || jsonb_build_object('t','ambiguous team stops send','ok',sqlstate='22023' and sqlerrm like 'More than one saved team%','msg',sqlerrm); end;
  -- unknown sport is rejected by the team resolver
  b := public.save_schedule_build(null,null,jsonb_build_object('setup',jsonb_build_object(
    'sport','Quidditch','gender','Boys','level','Varsity','season','Spring','year',2028,'division','QA D','meetings',1,
    'roster',jsonb_build_array('colts-neck','marlboro'),'dates',jsonb_build_array('2028-04-15')),
    'games',jsonb_build_array(jsonb_build_object('id',1,'date','2028-04-15','home','colts-neck','away','marlboro'))));
  bd := (b->>'id')::uuid;
  begin perform public.send_schedule_build(bd,1); r := r || jsonb_build_object('t','unlisted sport stops send','ok',false);
  exception when others then r := r || jsonb_build_object('t','unlisted sport stops send','ok',sqlstate='22023','msg',sqlerrm); end;
  r := r || jsonb_build_object('t','office cannot read assignments','ok',(select count(*) from public.schedule_assignments)=0);
  begin insert into public.schedule_assignments(build_id,match_id,school_id,document) values(ba,9,'marlboro','{}');
    r := r || jsonb_build_object('t','office direct assignment insert denied','ok',false);
  exception when others then r := r || jsonb_build_object('t','office direct assignment insert denied','ok',sqlstate='42501'); end;
  begin insert into public.schedule_builds(document,created_by_email) values('{}','marlboro-ad@qa.test');
    r := r || jsonb_build_object('t','direct build insert (forged creator) denied','ok',false);
  exception when others then r := r || jsonb_build_object('t','direct build insert (forged creator) denied','ok',sqlstate='42501'); end;
  begin update public.schedule_builds set created_by_email='office@qa.test' where id=ba;
    r := r || jsonb_build_object('t','direct build update denied','ok',false);
  exception when others then r := r || jsonb_build_object('t','direct build update denied','ok',sqlstate='42501'); end;
  execute 'reset role'; perform set_config('request.jwt.claims','',true);

  -- ---------- results of sending (owner view) ----------
  select id into t_cn_soccer from public.teams where school_id='colts-neck' and sport='Soccer' and gender='Boys' and level='Varsity' and season='Fall';
  select id into t_sr_soccer from public.teams where school_id='shore-regional' and sport='Soccer' and gender='Boys' and level='Varsity' and season='Fall';
  r := r || jsonb_build_object('t','send creates missing teams (Colts Neck, Shore Regional)','ok',t_cn_soccer is not null and t_sr_soccer is not null);
  r := r || jsonb_build_object('t','send reuses legacy team names; exactly 3 new teams (2 Soccer + Marlboro Track)','ok',
    (select count(*) from public.teams)=n_teams+3
    and not exists(select 1 from public.teams where school_id='marlboro' and sport='Soccer')
    and not exists(select 1 from public.teams where school_id='colts-neck' and sport='Track')
    and exists(select 1 from public.teams where school_id='marlboro' and sport='Track' and gender='Girls' and season='Winter'),
    'new',(select count(*) from public.teams)-n_teams);
  r := r || jsonb_build_object('t','assignment carries legacy spelling + team id','ok',
    (select bool_and(document->>'sport'='Boys Soccer' and (document->>'team_id')::uuid=t_marl_soccer and (document->>'season_year')::int=2027)
       from public.schedule_assignments where build_id=ba and school_id='marlboro')
    and (select bool_and(document->>'sport'='Winter Track' and (document->>'team_id')::uuid=t_cn_track) from public.schedule_assignments where build_id=bb and school_id='colts-neck'));
  r := r || jsonb_build_object('t','combined track-and-field names reused (no new Coed Track team)','ok',
    (select document->>'sport' from public.schedule_assignments where build_id=be and school_id='marlboro')='Winter Track and Field'
    and (select (document->>'team_id')::uuid from public.schedule_assignments where build_id=be and school_id='marlboro')=t_marl_tf
    and (select (document->>'team_id')::uuid from public.schedule_assignments where build_id=be and school_id='colts-neck')=t_cn_tf
    and not exists(select 1 from public.teams where gender='Coed' and sport='Track' and school_id in ('marlboro','colts-neck')));
  r := r || jsonb_build_object('t','winter year spans Dec/Jan as one season year (2027)','ok',
    (select bool_and((document->>'season_year')::int=2027) from public.schedule_assignments where build_id=bb)
    and exists(select 1 from public.team_seasons where team_id=t_cn_track and season_year=2027)
    and not exists(select 1 from public.team_seasons where team_id=t_cn_track and season_year=2028));
  r := r || jsonb_build_object('t','team-year rows added for every participating school','ok',
    (select count(*) from public.team_seasons ts where ts.season_year=2027 and ts.team_id in (t_marl_soccer,t_cn_soccer,t_sr_soccer,t_cn_track))=4);
  r := r || jsonb_build_object('t','assignments: 6 + 4 + 2 created, retry added none','ok',(select count(*) from public.schedule_assignments)=n_assign+12);
  r := r || jsonb_build_object('t','failed send rolled back its teams and assignments','ok',
    not exists(select 1 from public.teams where school_id='colts-neck' and sport='Basketball')
    and not exists(select 1 from public.schedule_assignments where build_id in (bc,bd))
    and (select state from public.schedule_builds where id=bc)='draft');
  r := r || jsonb_build_object('t','sending posts no games','ok',(select count(*) from public.games)=n_games and (select count(*) from public.published_games)=n_pub
    and (select bool_and(posted_at is null and game_id is null) from public.schedule_assignments where build_id in (ba,bb)));

  -- ---------- Marlboro AD: private assignments ----------
  perform set_config('request.jwt.claims',jsonb_build_object('sub',u_marl,'role','authenticated')::text,true);
  execute 'set local role authenticated';
  r := r || jsonb_build_object('t','AD reads only own school assignments','ok',
    (select count(*) from public.schedule_assignments)>0 and (select bool_and(school_id='marlboro') from public.schedule_assignments));
  r := r || jsonb_build_object('t','AD sees no masters without a builder or own save','ok',(select count(*) from public.schedule_builds)=0);
  select * into a from public.schedule_assignments where build_id=ba and match_id=1;
  doc := a.document || jsonb_build_object('start_time','16:00','team_id',t_cn_soccer,'school_id','colts-neck','sport','Soccer','location','Marlboro HS');
  res := public.save_schedule_assignment(a.id,a.revision,doc,false);
  select * into a from public.schedule_assignments where id=a.id;
  r := r || jsonb_build_object('t','private save keeps owner/team (forged ids ignored), legacy spelling restored','ok',
    a.document->>'school_id'='marlboro' and (a.document->>'team_id')::uuid=t_marl_soccer and a.document->>'sport'='Boys Soccer'
    and a.posted_at is null and a.game_id is null);
  res := public.save_schedule_assignment(a.id,a.revision,a.document,false);
  begin perform public.save_schedule_assignment(a.id,a.revision,a.document,false);
    r := r || jsonb_build_object('t','stale private save rejected','ok',false);
  exception when others then r := r || jsonb_build_object('t','stale private save rejected','ok',sqlstate='40001'); end;
  begin insert into public.teams(school_id,sport,gender,level,season) values('colts-neck','Golf','Boys','Varsity','Spring');
    r := r || jsonb_build_object('t','AD direct team insert for another school denied','ok',false);
  exception when others then r := r || jsonb_build_object('t','AD direct team insert for another school denied','ok',sqlstate='42501'); end;
  begin update public.schedule_assignments set posted_at=now() where school_id='marlboro';
    r := r || jsonb_build_object('t','AD direct assignment update denied','ok',false);
  exception when others then r := r || jsonb_build_object('t','AD direct assignment update denied','ok',sqlstate='42501'); end;
  r := r || jsonb_build_object('t','private saves created no games','ok',(select count(*) from public.games where school_id='marlboro')=n_marl);
  -- explicit post of match 3 (away at Shore Regional) with the controlled dropdown spelling
  select * into a from public.schedule_assignments where build_id=ba and match_id=3;
  res := public.save_schedule_assignment(a.id,a.revision,a.document || jsonb_build_object('sport','Soccer','location','Shore Regional HS','start_time','15:45'),true);
  g := (res->>'game_id')::uuid;
  r := r || jsonb_build_object('t','explicit post creates one game on the legacy team','ok',
    g is not null and (select team_id from public.games where id=g)=t_marl_soccer and (select school_id from public.games where id=g)='marlboro');
  begin perform public.save_schedule_assignment(a.id,(res->>'revision')::int,a.document,true);
    r := r || jsonb_build_object('t','re-post rejected','ok',false);
  exception when others then r := r || jsonb_build_object('t','re-post rejected','ok',sqlstate='40001'); end;
  -- ordinary AD game saving (replaced save_staff_game)
  g2 := public.save_staff_game(jsonb_build_object('school_id','marlboro','sport','Tennis','gender','Girls','level','Varsity','season','Fall',
    'game_date','2027-10-01','start_time','15:30','opponent_school_id','colts-neck','home_away','Home','location','Marlboro HS','status','Scheduled'));
  r := r || jsonb_build_object('t','ordinary save: exact team reused','ok',(select team_id from public.games where id=g2)=t_marl_tennis);
  x := (select revision from public.games where id=g2);
  perform public.save_staff_game(jsonb_build_object('id',g2,'revision',x,'school_id','marlboro','sport',' Tennis ','gender','Girls','level','Varsity','season','Fall',
    'game_date','2027-10-01','start_time','16:00','opponent_school_id','colts-neck','home_away','Home','location','Marlboro HS','status','Scheduled'));
  r := r || jsonb_build_object('t','ordinary edit: padded name reuses team, revision advances','ok',
    (select team_id from public.games where id=g2)=t_marl_tennis and (select revision from public.games where id=g2)>x);
  g := public.save_staff_game(jsonb_build_object('school_id','marlboro','sport','Soccer','gender','Boys','level','Varsity','season','Fall',
    'game_date','2027-10-03','start_time','15:30','opponent_school_id','colts-neck','home_away','Home','location','Marlboro HS','status','Scheduled'));
  r := r || jsonb_build_object('t','ordinary save: controlled name reuses legacy team','ok',(select team_id from public.games where id=g)=t_marl_soccer
    and not exists(select 1 from public.teams where school_id='marlboro' and sport='Soccer'));
  r := r || jsonb_build_object('t','ordinary save posts game (normal behavior)','ok',exists(select 1 from public.published_games where id=g2));
  g := public.save_staff_game(jsonb_build_object('school_id','marlboro','sport','Golf','gender','Boys','level','Varsity','season','Spring',
    'game_date','2028-04-03','start_time','15:30','opponent_name','QA Invitational','home_away','Away','location','QA Course','status','Scheduled'));
  r := r || jsonb_build_object('t','ordinary save: new team created as before','ok',exists(select 1 from public.teams where school_id='marlboro' and sport='Golf'));
  begin perform public.save_staff_game(jsonb_build_object('school_id','marlboro','sport','basketball','gender','Boys','level','Varsity','season','Winter',
    'game_date','2027-12-01','start_time','18:00','opponent_school_id','colts-neck','home_away','Home','location','Marlboro HS','status','Scheduled'));
    r := r || jsonb_build_object('t','ordinary save: ambiguous team stops for review','ok',false);
  exception when others then r := r || jsonb_build_object('t','ordinary save: ambiguous team stops for review','ok',sqlstate='22023','msg',sqlerrm); end;
  g := public.save_staff_game(jsonb_build_object('school_id','marlboro','sport','Basketball','gender','Boys','level','Varsity','season','Winter',
    'game_date','2027-12-02','start_time','18:00','opponent_school_id','colts-neck','home_away','Home','location','Marlboro HS','status','Scheduled'));
  r := r || jsonb_build_object('t','ordinary save: exact name wins over ambiguity','ok',(select team_id from public.games where id=g)=t_marl_bb1);
  begin perform public.save_staff_game(jsonb_build_object('school_id','colts-neck','sport','Tennis','gender','Girls','level','Varsity','season','Fall',
    'game_date','2027-10-05','start_time','15:30','opponent_school_id','marlboro','home_away','Home','location','CN HS','status','Scheduled'));
    r := r || jsonb_build_object('t','ordinary save: other school denied','ok',false);
  exception when others then r := r || jsonb_build_object('t','ordinary save: other school denied','ok',sqlstate='42501'); end;
  begin perform public.save_schedule_build(null,null,jsonb_build_object('setup','{}'::jsonb,'games','[]'::jsonb));
    r := r || jsonb_build_object('t','AD has no builder save','ok',false);
  exception when others then r := r || jsonb_build_object('t','AD has no builder save','ok',sqlstate='42501'); end;
  begin perform public.send_schedule_build(bc,1); r := r || jsonb_build_object('t','AD cannot send','ok',false);
  exception when others then r := r || jsonb_build_object('t','AD cannot send','ok',sqlstate='42501'); end;
  -- observation: existing same-date conflict check compares sport names literally
  select * into a from public.schedule_assignments where build_id=ba and match_id=1;
  perform public.save_staff_game(jsonb_build_object('school_id','marlboro','sport','Boys Soccer','gender','Boys','level','Varsity','season','Fall',
    'game_date','2027-09-14','start_time','10:00','opponent_name','QA Scrimmage','home_away','Home','location','Marlboro HS','status','Scheduled','game_type','Scrimmage'));
  begin perform public.save_schedule_assignment(a.id,a.revision,a.document || jsonb_build_object('location','Marlboro HS'),true);
    r := r || jsonb_build_object('t','same-date conflict blocks posting (stored spelling)','ok',false);
  exception when others then r := r || jsonb_build_object('t','same-date conflict blocks posting (stored spelling)','ok',sqlstate='22023'); end;
  begin perform public.save_schedule_assignment(a.id,a.revision,a.document || jsonb_build_object('location','Marlboro HS','sport','Soccer'),true);
    obs := obs || jsonb_build_object('conflict_check_with_controlled_spelling','NOT caught: second game created');
  exception when others then obs := obs || jsonb_build_object('conflict_check_with_controlled_spelling','caught ('||sqlstate||')'); end;
  execute 'reset role'; perform set_config('request.jwt.claims','',true);

  -- ---------- removal protection (Colts Neck AD) ----------
  perform set_config('request.jwt.claims',jsonb_build_object('sub',u_cn,'role','authenticated')::text,true);
  execute 'set local role authenticated';
  begin delete from public.teams where id=t_cn_soccer; r := r || jsonb_build_object('t','team with unposted assignments cannot be removed','ok',false);
  exception when others then r := r || jsonb_build_object('t','team with unposted assignments cannot be removed','ok',sqlstate='23503'); end;
  r := r || jsonb_build_object('t','team year with unposted assignments counts as in use','ok',shore_private.team_season_in_use(t_cn_soccer,2027));
  execute 'reset role'; perform set_config('request.jwt.claims','',true);
  -- Colts Neck AD trying Marlboro's assignment
  select id,revision,document into a from public.schedule_assignments where build_id=ba and school_id='marlboro' and posted_at is null limit 1;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',u_cn,'role','authenticated')::text,true);
  execute 'set local role authenticated';
  begin perform public.save_schedule_assignment(a.id,a.revision,a.document,false);
    r := r || jsonb_build_object('t','cross-school assignment save denied','ok',false);
  exception when others then r := r || jsonb_build_object('t','cross-school assignment save denied','ok',sqlstate='42501'); end;
  execute 'reset role'; perform set_config('request.jwt.claims','',true);

  -- ---------- saved schedule management (migration 2) ----------
  insert into public.schedule_builds(document,created_by_email) values('{"setup":{},"games":[]}','marlboro-ad@qa.test') returning id into m1;
  insert into public.schedule_builds(document,created_by_email) values('{"setup":{},"games":[]}','coltsneck-ad@qa.test') returning id into m2;
  insert into public.schedule_builds(document) values('{"setup":{},"games":[]}') returning id into m3;
  r := r || jsonb_build_object('t','no claims -> unknown creator','ok',(select created_by_email from public.schedule_builds where id=m3) is null);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',u_office,'role','authenticated')::text,true);
  insert into public.schedule_builds(document) values('{"setup":{},"games":[]}') returning id into mx;
  insert into public.schedule_assignments(build_id,match_id,school_id,document)
    values(mx,1,'marlboro','{"sport":"Soccer","gender":"Boys","level":"Varsity","season":"Fall","game_date":"2027-09-20"}');
  perform set_config('request.jwt.claims','',true);
  -- Marlboro AD: own saves only
  perform set_config('request.jwt.claims',jsonb_build_object('sub',u_marl,'role','authenticated')::text,true);
  execute 'set local role authenticated';
  r := r || jsonb_build_object('t','AD sees only own saves','ok',(select array_agg(id) from public.schedule_builds)=array[m1]);
  begin perform public.delete_schedule_build(m2,1); r := r || jsonb_build_object('t','AD cannot delete another AD save','ok',false);
  exception when others then r := r || jsonb_build_object('t','AD cannot delete another AD save','ok',sqlstate='42501'); end;
  begin perform public.delete_schedule_build(m3,1); r := r || jsonb_build_object('t','AD cannot delete unknown-creator save','ok',false);
  exception when others then r := r || jsonb_build_object('t','AD cannot delete unknown-creator save','ok',sqlstate='42501'); end;
  begin perform public.delete_schedule_build(m1,7); r := r || jsonb_build_object('t','stale revision rejected','ok',false);
  exception when others then r := r || jsonb_build_object('t','stale revision rejected','ok',sqlstate='40001'); end;
  begin perform public.delete_schedule_build(m1,null); r := r || jsonb_build_object('t','missing revision rejected','ok',false);
  exception when others then r := r || jsonb_build_object('t','missing revision rejected','ok',sqlstate='40001'); end;
  begin perform public.delete_schedule_build(gen_random_uuid(),1); r := r || jsonb_build_object('t','missing save rejected','ok',false);
  exception when others then r := r || jsonb_build_object('t','missing save rejected','ok',sqlstate='42501'); end;
  begin delete from public.schedule_builds where id=m1; r := r || jsonb_build_object('t','direct delete denied','ok',false);
  exception when others then r := r || jsonb_build_object('t','direct delete denied','ok',sqlstate='42501'); end;
  g := public.delete_schedule_build(m1,1);
  r := r || jsonb_build_object('t','AD deletes own unfinished save','ok',g=m1 and not exists(select 1 from public.schedule_builds where id=m1));
  begin perform public.delete_schedule_build(m1,1); r := r || jsonb_build_object('t','deleted id stays rejected','ok',false);
  exception when others then r := r || jsonb_build_object('t','deleted id stays rejected','ok',sqlstate='42501'); end;
  execute 'reset role'; perform set_config('request.jwt.claims','',true);
  -- office / site admin
  perform set_config('request.jwt.claims',jsonb_build_object('sub',u_office,'role','authenticated')::text,true);
  execute 'set local role authenticated';
  r := r || jsonb_build_object('t','office sees all saves incl. unknown creator','ok',
    (select count(*) from public.schedule_builds)=(n_builds_before+5+3) and exists(select 1 from public.schedule_builds where id=m3));
  begin perform public.delete_schedule_build(ba,2); r := r || jsonb_build_object('t','sent master cannot be deleted','ok',false);
  exception when others then r := r || jsonb_build_object('t','sent master cannot be deleted','ok',sqlstate='22023'); end;
  begin perform public.delete_schedule_build(mx,1); r := r || jsonb_build_object('t','draft with assignments cannot be deleted','ok',false);
  exception when others then r := r || jsonb_build_object('t','draft with assignments cannot be deleted','ok',sqlstate='22023'); end;
  r := r || jsonb_build_object('t','office deletes unknown-creator draft','ok',public.delete_schedule_build(m3,1)=m3);
  execute 'reset role'; perform set_config('request.jwt.claims','',true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',u_admin,'role','authenticated')::text,true);
  execute 'set local role authenticated';
  r := r || jsonb_build_object('t','site admin deletes another creator''s draft','ok',public.delete_schedule_build(m2,1)=m2);
  b := public.save_schedule_build(null,null,jsonb_build_object('setup','{}'::jsonb,'games','[]'::jsonb));
  r := r || jsonb_build_object('t','site admin save records creator','ok',b->>'created_by_email'='admin@qa.test');
  execute 'reset role'; perform set_config('request.jwt.claims','',true);

  -- ---------- anonymous ----------
  perform set_config('request.jwt.claims',jsonb_build_object('role','anon')::text,true);
  execute 'set local role anon';
  begin perform public.delete_schedule_build(bc,1); r := r || jsonb_build_object('t','anon delete denied','ok',false);
  exception when others then r := r || jsonb_build_object('t','anon delete denied','ok',sqlstate='42501'); end;
  begin perform public.send_schedule_build(bc,1); r := r || jsonb_build_object('t','anon send denied','ok',false);
  exception when others then r := r || jsonb_build_object('t','anon send denied','ok',sqlstate='42501'); end;
  begin perform count(*) from public.schedule_builds; r := r || jsonb_build_object('t','anon read of saves denied','ok',false);
  exception when others then r := r || jsonb_build_object('t','anon read of saves denied','ok',sqlstate='42501'); end;
  begin perform shore_private.team_sport_name('Soccer','Boys'); r := r || jsonb_build_object('t','anon cannot call resolver','ok',false);
  exception when others then r := r || jsonb_build_object('t','anon cannot call resolver','ok',sqlstate='42501'); end;
  execute 'reset role'; perform set_config('request.jwt.claims','',true);

  -- ---------- removed invitation ----------
  insert into public.schedule_builds(document,created_by_email) values('{"setup":{},"games":[]}','coltsneck-ad@qa.test') returning id into m2;
  delete from public.users where email='coltsneck-ad@qa.test';
  perform set_config('request.jwt.claims',jsonb_build_object('sub',u_cn,'role','authenticated')::text,true);
  execute 'set local role authenticated';
  r := r || jsonb_build_object('t','removed invitation: no saves or assignments visible','ok',
    (select count(*) from public.schedule_builds)=0 and (select count(*) from public.schedule_assignments)=0);
  begin perform public.delete_schedule_build(m2,1); r := r || jsonb_build_object('t','removed invitation: delete denied','ok',false);
  exception when others then r := r || jsonb_build_object('t','removed invitation: delete denied','ok',sqlstate='42501'); end;
  execute 'reset role'; perform set_config('request.jwt.claims','',true);

  -- ---------- sent records intact ----------
  r := r || jsonb_build_object('t','sent masters and assignments intact','ok',
    (select count(*) from public.schedule_builds where id in (ba,bb) and state='sent')=2
    and (select count(*) from public.schedule_assignments where build_id in (ba,bb))=10);

  select count(*) into x from jsonb_array_elements(r) e where (e->>'ok')::boolean;
  select count(*) into y from jsonb_array_elements(r) e;
  raise exception 'REHEARSAL % of % passed | failed: % | observations: %', x, y,
    coalesce((select jsonb_agg(e) from jsonb_array_elements(r) e where not (e->>'ok')::boolean),'[]'), obs;
end $chk$;
