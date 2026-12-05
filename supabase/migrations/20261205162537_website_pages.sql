-- Website Updates: conference admins and site admins edit Information page sections (About first) from the staff
-- view. Edits save as a private draft; Publish copies the draft to the public page and keeps a version to restore.
-- Visitors read only the published copy. Nobody reads or writes the tables directly; the functions below decide.
-- Apply to the test project first; never to the live project without Greg.

create table public.site_pages (
  slug text primary key check (slug in ('about')),
  draft jsonb check (draft is null or (coalesce(jsonb_typeof(draft->'blocks') = 'array', false) and octet_length(draft::text) <= 100000)),
  published jsonb check (published is null or (coalesce(jsonb_typeof(published->'blocks') = 'array', false) and octet_length(published::text) <= 100000)),
  draft_updated_at timestamptz,
  draft_updated_by text,
  published_at timestamptz,
  published_by text
);
create table public.site_page_versions (
  id bigint generated always as identity primary key,
  slug text not null references public.site_pages(slug),
  content jsonb not null,
  published_at timestamptz not null default now(),
  published_by text
);
alter table public.site_pages enable row level security;
alter table public.site_page_versions enable row level security;
revoke all on public.site_pages, public.site_page_versions from public, anon, authenticated;

-- Anyone: the published page, or null when nothing has been published (the site then shows its built-in text).
create function public.read_site_page(p_slug text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select p.published from public.site_pages p where p.slug = p_slug;
$$;
revoke all on function public.read_site_page(text) from public;
grant execute on function public.read_site_page(text) to anon, authenticated;

-- Editors: the draft, the published copy and the last 20 versions.
create function public.read_site_page_draft(p_slug text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not shore_private.can_manage_documents() then
    raise exception 'Only conference admins can update the website.' using errcode = '42501';
  end if;
  return (select jsonb_build_object(
    'draft', p.draft, 'published', p.published,
    'draft_updated_at', p.draft_updated_at, 'draft_updated_by', p.draft_updated_by,
    'published_at', p.published_at, 'published_by', p.published_by,
    'versions', coalesce((select jsonb_agg(jsonb_build_object('id', v.id, 'published_at', v.published_at,
      'published_by', v.published_by) order by v.id desc)
      from (select * from public.site_page_versions v where v.slug = p_slug order by v.id desc limit 20) v), '[]'::jsonb))
    from (select p_slug as slug) s left join public.site_pages p on p.slug = s.slug);
end;
$$;

create function public.save_site_page_draft(p_slug text, p_content jsonb)
returns timestamptz language plpgsql security definer set search_path = '' as $$
declare saved timestamptz := now();
begin
  if not shore_private.can_manage_documents() then
    raise exception 'Only conference admins can update the website.' using errcode = '42501';
  end if;
  insert into public.site_pages (slug, draft, draft_updated_at, draft_updated_by)
  values (p_slug, p_content, saved, shore_private.verified_staff_email())
  on conflict (slug) do update set draft = excluded.draft, draft_updated_at = excluded.draft_updated_at,
    draft_updated_by = excluded.draft_updated_by;
  return saved;
end;
$$;

create function public.publish_site_page(p_slug text)
returns timestamptz language plpgsql security definer set search_path = '' as $$
declare
  page public.site_pages;
  editor text := shore_private.verified_staff_email();
begin
  if not shore_private.can_manage_documents() then
    raise exception 'Only conference admins can update the website.' using errcode = '42501';
  end if;
  select * into page from public.site_pages where slug = p_slug for update;
  if page.draft is null then
    raise exception 'There are no changes to publish.' using errcode = '22023';
  end if;
  update public.site_pages set published = page.draft, published_at = now(), published_by = editor,
    draft = null, draft_updated_at = null, draft_updated_by = null
  where slug = p_slug;
  insert into public.site_page_versions (slug, content, published_by) values (p_slug, page.draft, editor);
  return now();
end;
$$;

create function public.discard_site_page_draft(p_slug text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not shore_private.can_manage_documents() then
    raise exception 'Only conference admins can update the website.' using errcode = '42501';
  end if;
  update public.site_pages set draft = null, draft_updated_at = null, draft_updated_by = null where slug = p_slug;
end;
$$;

-- Puts an earlier published version back as the draft; it goes public only when published again.
create function public.restore_site_page_version(p_slug text, p_version bigint)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare content jsonb;
begin
  if not shore_private.can_manage_documents() then
    raise exception 'Only conference admins can update the website.' using errcode = '42501';
  end if;
  select v.content into content from public.site_page_versions v where v.slug = p_slug and v.id = p_version;
  if content is null then
    raise exception 'That version was not found.' using errcode = '22023';
  end if;
  perform public.save_site_page_draft(p_slug, content);
  return content;
end;
$$;

revoke all on function public.read_site_page_draft(text), public.save_site_page_draft(text, jsonb),
  public.publish_site_page(text), public.discard_site_page_draft(text),
  public.restore_site_page_version(text, bigint) from public, anon;
grant execute on function public.read_site_page_draft(text), public.save_site_page_draft(text, jsonb),
  public.publish_site_page(text), public.discard_site_page_draft(text),
  public.restore_site_page_version(text, bigint) to authenticated;
