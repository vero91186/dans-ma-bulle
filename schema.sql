-- MesLivres : schéma Supabase (à coller dans SQL Editor puis « Run »)
-- Chaque ligne appartient à un utilisateur ; la sécurité par ligne (RLS) empêche tout accès aux données des autres.

create table if not exists public.ml_series (
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  id         text not null,
  name       text not null,
  total      int,
  found      jsonb not null default '[]'::jsonb,
  checked_at timestamptz,
  cover      text,
  primary key (user_id, id)
);

create table if not exists public.ml_books (
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  id         text not null,
  title      text not null default '',
  authors    text,
  series_id  text,
  tome       int,
  isbn       text,
  cover      text,
  status     text not null default 'toread' check (status in ('toread','reading','read','wish')),
  rating     numeric(2,1) check (rating between 0 and 5),
  pages      int,
  page       int,
  start_date date,
  end_date   date,
  publisher  text,
  pubdate    text,
  tags       text,
  review     text,
  summary    text,
  kind       text,
  calibre_id int,
  fav        int,
  extra      jsonb not null default '{}'::jsonb,
  loan       text,
  added_at   timestamptz default now(),
  primary key (user_id, id)
);

create table if not exists public.ml_sessions (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  id      text not null,
  book_id text not null,
  day     date not null,
  pages   int  not null default 0,
  primary key (user_id, id)
);

create table if not exists public.ml_settings (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  goal    jsonb not null default '{}'::jsonb
);

create index if not exists ml_books_user_series on public.ml_books (user_id, series_id);
create index if not exists ml_books_user_status on public.ml_books (user_id, status);
create index if not exists ml_books_user_isbn   on public.ml_books (user_id, isbn);
create index if not exists ml_sessions_user_book on public.ml_sessions (user_id, book_id);

alter table public.ml_series   enable row level security;
alter table public.ml_books    enable row level security;
alter table public.ml_sessions enable row level security;
alter table public.ml_settings enable row level security;

drop policy if exists "series: mes lignes"   on public.ml_series;
drop policy if exists "books: mes lignes"    on public.ml_books;
drop policy if exists "sessions: mes lignes" on public.ml_sessions;
drop policy if exists "settings: mes lignes" on public.ml_settings;

create policy "series: mes lignes"   on public.ml_series   for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "books: mes lignes"    on public.ml_books    for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "sessions: mes lignes" on public.ml_sessions for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "settings: mes lignes" on public.ml_settings for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Mise à jour d'une base existante (rejouable) :
alter table ml_books add column if not exists summary text;
alter table ml_series add column if not exists cover text;
alter table ml_books add column if not exists kind text;
alter table ml_books add column if not exists calibre_id int;
create index if not exists ml_books_user_calibre on public.ml_books (user_id, calibre_id);
alter table ml_books add column if not exists fav int;
alter table ml_books add column if not exists extra jsonb not null default '{}'::jsonb;

-- Couvertures venant de Calibre (stockage public en lecture, écriture réservée à ton dossier) :
insert into storage.buckets (id, name, public) values ('couvertures', 'couvertures', true) on conflict (id) do update set public = true;
drop policy if exists "couvertures: ecrire" on storage.objects;
drop policy if exists "couvertures: modifier" on storage.objects;
drop policy if exists "couvertures: lire" on storage.objects;
create policy "couvertures: ecrire"  on storage.objects for insert to authenticated with check (bucket_id = 'couvertures' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "couvertures: modifier" on storage.objects for update to authenticated using (bucket_id = 'couvertures' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "couvertures: lire"    on storage.objects for select to authenticated using (bucket_id = 'couvertures');
