-- Undoes 20261224180000_schedule_progress.sql. Schedules, assignments and games are untouched; only the record of which
-- ADs were emailed is lost. Run only with Greg's approval, then record it.
begin;
drop function public.read_schedule_progress();
drop function public.schedule_email_recipients(uuid);
drop function public.record_schedule_emails(uuid, jsonb);
drop function shore_private.check_schedule_email(uuid);
drop table public.schedule_emails;
commit;
