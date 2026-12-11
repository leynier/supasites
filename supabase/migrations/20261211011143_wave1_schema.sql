-- Wave 1: profiles, pages, comments, the private `pages` bucket and their policies.

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- profiles
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  user_name text,
  avatar_url text,
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

create policy "profiles are readable by everyone"
  on public.profiles for select
  to anon, authenticated
  using (true);

grant select on public.profiles to anon, authenticated;
grant all on public.profiles to service_role;

create function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, user_name, avatar_url)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data ->> 'user_name', ''), split_part(new.email, '@', 1)),
    new.raw_user_meta_data ->> 'avatar_url'
  )
  on conflict (id) do update
    set user_name = excluded.user_name,
        avatar_url = excluded.avatar_url;
  return new;
end;
$$;

revoke execute on function private.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_saved
  after insert or update of raw_user_meta_data, email on auth.users
  for each row execute function private.handle_new_user();

insert into public.profiles (id, user_name, avatar_url)
select
  u.id,
  coalesce(nullif(u.raw_user_meta_data ->> 'user_name', ''), split_part(u.email, '@', 1)),
  u.raw_user_meta_data ->> 'avatar_url'
from auth.users u
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- shared trigger: updated_at
-- ---------------------------------------------------------------------------
create function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- pages
-- ---------------------------------------------------------------------------
create table public.pages (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  slug text not null unique check (slug ~ '^[a-z0-9]{8}$'),
  title text not null check (char_length(title) between 1 and 300),
  format text not null check (format in ('html', 'markdown')),
  visibility text not null default 'unlisted' check (visibility in ('public', 'unlisted', 'private')),
  version int not null default 1 check (version >= 1),
  size_bytes int not null default 0 check (size_bytes >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index pages_owner_id_updated_at_idx on public.pages (owner_id, updated_at desc);

create trigger pages_set_updated_at
  before update on public.pages
  for each row execute function private.set_updated_at();

alter table public.pages enable row level security;

create policy "pages are readable when public, unlisted or owned"
  on public.pages for select
  to anon, authenticated
  using (visibility in ('public', 'unlisted') or owner_id = (select auth.uid()));

create policy "owners insert their pages"
  on public.pages for insert
  to authenticated
  with check (owner_id = (select auth.uid()));

create policy "owners update their pages"
  on public.pages for update
  to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

create policy "owners delete their pages"
  on public.pages for delete
  to authenticated
  using (owner_id = (select auth.uid()));

grant select on public.pages to anon;
grant select, insert, update, delete on public.pages to authenticated;
grant all on public.pages to service_role;

-- ---------------------------------------------------------------------------
-- comments
-- ---------------------------------------------------------------------------
create table public.comments (
  id uuid primary key default gen_random_uuid(),
  page_id uuid not null references public.pages (id) on delete cascade,
  author_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  author_name text not null,
  author_avatar text,
  body text not null check (char_length(body) between 1 and 2000),
  resolved boolean not null default false,
  created_at timestamptz not null default now()
);

create index comments_page_id_created_at_idx on public.comments (page_id, created_at);
create index comments_author_id_idx on public.comments (author_id);

-- The author's name and avatar always come from their profile, never from the client.
create function private.set_comment_author()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.profiles%rowtype;
begin
  select * into p from public.profiles where id = new.author_id;
  if found then
    new.author_name := coalesce(p.user_name, new.author_name, 'anonymous');
    new.author_avatar := p.avatar_url;
  end if;
  new.author_name := coalesce(new.author_name, 'anonymous');
  return new;
end;
$$;

revoke execute on function private.set_comment_author() from public, anon, authenticated;

create trigger comments_set_author
  before insert on public.comments
  for each row execute function private.set_comment_author();

alter table public.comments enable row level security;

create policy "comments are readable with their page"
  on public.comments for select
  to anon, authenticated
  using (exists (select 1 from public.pages p where p.id = page_id));

create policy "signed-in users comment on pages they can read"
  on public.comments for insert
  to authenticated
  with check (
    author_id = (select auth.uid())
    and exists (select 1 from public.pages p where p.id = page_id)
  );

create policy "authors and page owners update comments"
  on public.comments for update
  to authenticated
  using (
    author_id = (select auth.uid())
    or exists (select 1 from public.pages p where p.id = page_id and p.owner_id = (select auth.uid()))
  )
  with check (
    author_id = (select auth.uid())
    or exists (select 1 from public.pages p where p.id = page_id and p.owner_id = (select auth.uid()))
  );

create policy "authors and page owners delete comments"
  on public.comments for delete
  to authenticated
  using (
    author_id = (select auth.uid())
    or exists (select 1 from public.pages p where p.id = page_id and p.owner_id = (select auth.uid()))
  );

grant select on public.comments to anon;
grant select, insert, delete on public.comments to authenticated;
grant update (resolved) on public.comments to authenticated;
grant all on public.comments to service_role;

alter table public.comments replica identity full;
alter publication supabase_realtime add table public.comments;

-- ---------------------------------------------------------------------------
-- storage: private bucket `pages`, objects at <owner_id>/<page_id>/v<version>.<html|md>
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('pages', 'pages', false)
on conflict (id) do nothing;

create policy "page objects are readable with their page"
  on storage.objects for select
  to anon, authenticated
  using (
    bucket_id = 'pages'
    and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or exists (select 1 from public.pages p where p.id::text = (storage.foldername(name))[2])
    )
  );

create policy "owners upload page objects"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'pages' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "owners update page objects"
  on storage.objects for update
  to authenticated
  using (bucket_id = 'pages' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'pages' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "owners delete page objects"
  on storage.objects for delete
  to authenticated
  using (bucket_id = 'pages' and (storage.foldername(name))[1] = (select auth.uid())::text);
