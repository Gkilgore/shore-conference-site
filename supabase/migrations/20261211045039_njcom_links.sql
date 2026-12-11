-- NJ.com school and team coverage. Store link settings only; an invitation with site-admin access is required to edit.
create table public.njcom_school_links (
  school_id text primary key references public.schools(slug),
  njcom_slug text check (length(njcom_slug) <= 120 and njcom_slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  homepage_override text check (length(homepage_override) <= 240 and
    homepage_override ~ '^https://highschoolsports[.]nj[.]com/school/[a-z0-9]+(-[a-z0-9]+)*$'),
  enabled boolean not null default false,
  verification_status text not null default 'missing' check (verification_status in ('missing','candidate','verified')),
  revision uuid not null default gen_random_uuid(),
  check (verification_status <> 'verified' or coalesce(njcom_slug, homepage_override) is not null)
);

create table public.njcom_sport_links (
  sport_key text primary key check (length(sport_key) <= 120 and sport_key ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  sport text not null check (length(btrim(sport)) between 1 and 60),
  gender text not null check (gender in ('Boys','Girls','Coed')),
  season text not null check (season in ('Fall','Winter','Spring')),
  njcom_slug text check (length(njcom_slug) <= 120 and njcom_slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  enabled boolean not null default false,
  verification_status text not null default 'missing' check (verification_status in ('missing','candidate','verified')),
  revision uuid not null default gen_random_uuid(),
  check (verification_status <> 'verified' or njcom_slug is not null),
  unique (sport, gender, season)
);

create table public.njcom_school_sports (
  school_id text not null references public.njcom_school_links(school_id),
  sport_key text not null references public.njcom_sport_links(sport_key),
  academic_year_start integer check (academic_year_start between 2000 and 2200),
  offered boolean not null default true,
  url_override text,
  enabled boolean not null default false,
  verification_status text not null default 'missing' check (verification_status in ('missing','candidate','verified')),
  revision uuid not null default gen_random_uuid(),
  unique nulls not distinct (school_id, sport_key, academic_year_start),
  check (url_override is null or (academic_year_start is not null and length(url_override) <= 400 and
    url_override ~ '^https://highschoolsports[.]nj[.]com/school/[a-z0-9]+(-[a-z0-9]+)*/[a-z0-9]+(-[a-z0-9]+)*/season/[0-9]{4}-[0-9]{4}$' and
    split_part(url_override, '/', 8) = academic_year_start::text || '-' || (academic_year_start + 1)::text))
);
create index njcom_offerings_by_sport on public.njcom_school_sports(sport_key);

-- The editor includes the revision it loaded when saving an edit.
create function shore_private.njcom_revision() returns trigger language plpgsql set search_path = '' as $$
begin
  new.revision := gen_random_uuid();
  return new;
end;
$$;
revoke all on function shore_private.njcom_revision() from public, anon, authenticated;

-- Public reads include disabled settings and year exceptions so those decisions take precedence over defaults.
do $$
declare target regclass;
begin
  foreach target in array array['public.njcom_school_links'::regclass, 'public.njcom_sport_links'::regclass,
                                'public.njcom_school_sports'::regclass] loop
    execute format('alter table %s enable row level security', target);
    execute format('revoke all on %s from public, anon, authenticated', target);
    execute format('grant select on %s to anon, authenticated', target);
    execute format('grant insert, update on %s to authenticated', target);
    execute format('create policy njcom_read on %s for select to anon, authenticated using (true)', target);
    execute format('create policy njcom_add on %s for insert to authenticated
      with check ((select (shore_private.staff_actor()).role) = ''site_admin'')', target);
    execute format('create policy njcom_edit on %s for update to authenticated
      using ((select (shore_private.staff_actor()).role) = ''site_admin'')
      with check ((select (shore_private.staff_actor()).role) = ''site_admin'')', target);
    execute format('create trigger njcom_change_revision before update on %s
      for each row execute function shore_private.njcom_revision()', target);
  end loop;
end;
$$;
