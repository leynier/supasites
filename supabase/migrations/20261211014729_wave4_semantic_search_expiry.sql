-- Wave 4: semantic search (pgvector, gte-small 384-d embeddings), related pages and expiry (pg_cron).

create extension if not exists vector with schema extensions;
create extension if not exists pg_cron;

alter table public.pages
  add column embedding extensions.vector(384),
  add column expires_at timestamptz;

create index pages_embedding_idx on public.pages using hnsw (embedding extensions.vector_cosine_ops);
create index pages_expires_at_idx on public.pages (expires_at) where expires_at is not null;

-- Storing an embedding or counting a view must not bump updated_at.
create or replace function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (to_jsonb(new) - 'view_count' - 'updated_at' - 'fts' - 'embedding')
     is distinct from (to_jsonb(old) - 'view_count' - 'updated_at' - 'fts' - 'embedding') then
    new.updated_at := now();
  end if;
  return new;
end;
$$;

-- Nearest pages to a query embedding among the caller's own pages and public pages.
create function public.match_pages(query_embedding extensions.vector(384), match_count int default 10)
returns table (id uuid, slug text, title text, similarity double precision)
language sql
stable
security invoker
set search_path = ''
as $$
  select p.id, p.slug, p.title, 1 - (p.embedding operator(extensions.<=>) query_embedding) as similarity
  from public.pages p
  where p.embedding is not null
    and (p.owner_id = (select auth.uid()) or p.visibility = 'public')
  order by p.embedding operator(extensions.<=>) query_embedding
  limit least(greatest(coalesce(match_count, 10), 1), 50);
$$;

-- Pages similar to a page the caller can read, among the caller's own pages and public pages.
create function public.related_pages(p_slug text, match_count int default 5)
returns table (id uuid, slug text, title text, similarity double precision)
language sql
stable
security invoker
set search_path = ''
as $$
  select p.id, p.slug, p.title, 1 - (p.embedding operator(extensions.<=>) src.embedding) as similarity
  from public.pages src
  join public.pages p on p.id <> src.id and p.embedding is not null
  where src.slug = p_slug
    and src.embedding is not null
    and (p.owner_id = (select auth.uid()) or p.visibility = 'public')
  order by p.embedding operator(extensions.<=>) src.embedding
  limit least(greatest(coalesce(match_count, 5), 1), 20);
$$;

revoke execute on function public.match_pages(extensions.vector, int) from public;
revoke execute on function public.related_pages(text, int) from public;
grant execute on function public.match_pages(extensions.vector, int) to anon, authenticated, service_role;
grant execute on function public.related_pages(text, int) to anon, authenticated, service_role;

-- Expired pages are deleted every 5 minutes (their comments and versions cascade).
select cron.schedule(
  'supasites-expire',
  '*/5 * * * *',
  $$delete from public.pages where expires_at is not null and expires_at < now()$$
);
