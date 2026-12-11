-- Wave 2: search, views, version history, threaded and anchored comments.

-- ---------------------------------------------------------------------------
-- pages: content_text, fts, view_count
-- ---------------------------------------------------------------------------
alter table public.pages
  add column content_text text,
  add column view_count int not null default 0 check (view_count >= 0),
  add column fts tsvector generated always as (
    setweight(to_tsvector('simple'::regconfig, coalesce(title, '')), 'A')
    || setweight(to_tsvector('simple'::regconfig, coalesce(content_text, '')), 'B')
  ) stored;

create index pages_fts_idx on public.pages using gin (fts);

-- Counting a view must not bump updated_at (it orders the dashboard).
create or replace function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (to_jsonb(new) - 'view_count' - 'updated_at' - 'fts') is distinct from (to_jsonb(old) - 'view_count' - 'updated_at' - 'fts') then
    new.updated_at := now();
  end if;
  return new;
end;
$$;
create index pages_public_updated_at_idx on public.pages (updated_at desc) where visibility = 'public';

-- ---------------------------------------------------------------------------
-- page_versions
-- ---------------------------------------------------------------------------
create table public.page_versions (
  id uuid primary key default gen_random_uuid(),
  page_id uuid not null references public.pages (id) on delete cascade,
  version int not null check (version >= 1),
  storage_path text not null,
  size_bytes int not null default 0 check (size_bytes >= 0),
  created_at timestamptz not null default now(),
  unique (page_id, version)
);

alter table public.page_versions enable row level security;

create policy "versions are readable with their page"
  on public.page_versions for select
  to anon, authenticated
  using (exists (select 1 from public.pages p where p.id = page_id));

create policy "page owners insert versions"
  on public.page_versions for insert
  to authenticated
  with check (exists (select 1 from public.pages p where p.id = page_id and p.owner_id = (select auth.uid())));

grant select on public.page_versions to anon;
grant select, insert on public.page_versions to authenticated;
grant all on public.page_versions to service_role;

insert into public.page_versions (page_id, version, storage_path, size_bytes, created_at)
select
  p.id,
  p.version,
  p.owner_id || '/' || p.id || '/v' || p.version || case when p.format = 'html' then '.html' else '.md' end,
  p.size_bytes,
  p.updated_at
from public.pages p
on conflict (page_id, version) do nothing;

-- ---------------------------------------------------------------------------
-- comments: replies, anchors, source, version
-- ---------------------------------------------------------------------------
alter table public.comments
  add column parent_id uuid references public.comments (id) on delete cascade,
  add column anchor jsonb check (anchor is null or (jsonb_typeof(anchor) = 'object' and anchor ? 'exact')),
  add column source text not null default 'web' check (source in ('web', 'agent')),
  add column version int check (version is null or version >= 1);

create index comments_parent_id_idx on public.comments (parent_id) where parent_id is not null;
create index comments_page_id_open_idx on public.comments (page_id) where resolved = false and parent_id is null;

alter table public.comments replica identity full;

-- Author from the profile (" (agent)" suffix for agent replies), version defaults to the page's
-- current version, and a reply must be a direct reply to a top-level comment on the same page.
create or replace function private.set_comment_author()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.profiles%rowtype;
  parent public.comments%rowtype;
begin
  select * into p from public.profiles where id = new.author_id;
  if found then
    new.author_name := coalesce(p.user_name, new.author_name, 'anonymous');
    new.author_avatar := p.avatar_url;
  end if;
  new.author_name := coalesce(new.author_name, 'anonymous');
  if new.source = 'agent' and new.author_name not like '% (agent)' then
    new.author_name := new.author_name || ' (agent)';
  end if;

  if new.parent_id is not null then
    select * into parent from public.comments where id = new.parent_id;
    if not found or parent.page_id <> new.page_id then
      raise exception 'A reply must belong to the same page as its comment' using errcode = '23514';
    end if;
    if parent.parent_id is not null then
      new.parent_id := parent.parent_id;
    end if;
    new.anchor := coalesce(new.anchor, parent.anchor);
  end if;

  if new.version is null then
    select version into new.version from public.pages where id = new.page_id;
  end if;
  return new;
end;
$$;

revoke execute on function private.set_comment_author() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- search_pages: the caller's own pages plus public pages, ranked by fts
-- ---------------------------------------------------------------------------
create function public.search_pages(q text, match_limit int default 20)
returns table (
  id uuid,
  slug text,
  title text,
  format text,
  visibility text,
  version int,
  view_count int,
  owner_id uuid,
  updated_at timestamptz,
  rank real,
  snippet text
)
language sql
stable
security invoker
set search_path = ''
as $$
  with query as (
    select websearch_to_tsquery('simple'::regconfig, coalesce(q, '')) as tsq
  ), hits as (
    select p.*, ts_rank_cd(p.fts, query.tsq) as rank
    from public.pages p, query
    where p.fts @@ query.tsq
      and (p.owner_id = (select auth.uid()) or p.visibility = 'public')
    order by rank desc, p.updated_at desc
    limit least(greatest(coalesce(match_limit, 20), 1), 50)
  )
  select
    h.id, h.slug, h.title, h.format, h.visibility, h.version, h.view_count, h.owner_id, h.updated_at, h.rank,
    ts_headline('simple'::regconfig, coalesce(h.content_text, ''), query.tsq,
      'StartSel=«, StopSel=», MaxWords=30, MinWords=12, MaxFragments=1') as snippet
  from hits h, query
  order by h.rank desc, h.updated_at desc;
$$;

revoke execute on function public.search_pages(text, int) from public;
grant execute on function public.search_pages(text, int) to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- record_view: anyone may count a view of a non-private page
-- ---------------------------------------------------------------------------
create function public.record_view(p_slug text)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.pages
     set view_count = view_count + 1
   where slug = p_slug
     and visibility <> 'private';
$$;

revoke execute on function public.record_view(text) from public;
grant execute on function public.record_view(text) to anon, authenticated, service_role;
