-- Sauvegarde hebdomadaire automatique (chaque dimanche à 3 h), 3 dernières copies conservées.
create table if not exists public.ml_backups (
  id bigint generated always as identity primary key,
  user_id uuid not null,
  at timestamptz not null default now(),
  counts jsonb,
  data jsonb not null
);
alter table public.ml_backups enable row level security;
drop policy if exists "backups: lire les miens" on public.ml_backups;
create policy "backups: lire les miens" on public.ml_backups for select to authenticated using (user_id = (select auth.uid()));

create or replace function public.ml_snapshot() returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into ml_backups (user_id, counts, data)
  select u.user_id,
    jsonb_build_object('books', (select count(*) from ml_books where user_id = u.user_id), 'series', (select count(*) from ml_series where user_id = u.user_id)),
    jsonb_build_object(
      'books',    (select coalesce(jsonb_agg(to_jsonb(b) - 'user_id'), '[]'::jsonb) from ml_books b    where b.user_id = u.user_id),
      'series',   (select coalesce(jsonb_agg(to_jsonb(s) - 'user_id'), '[]'::jsonb) from ml_series s   where s.user_id = u.user_id),
      'sessions', (select coalesce(jsonb_agg(to_jsonb(x) - 'user_id'), '[]'::jsonb) from ml_sessions x where x.user_id = u.user_id),
      'goal',     (select goal from ml_settings g where g.user_id = u.user_id))
  from (select distinct user_id from ml_books) u;
  delete from ml_backups d using (
    select id, row_number() over (partition by user_id order by at desc) rn from ml_backups) r
  where d.id = r.id and r.rn > 3;
end $$;
revoke all on function public.ml_snapshot() from public, anon, authenticated;

create extension if not exists pg_cron;
select cron.unschedule('ml-sauvegarde-hebdo') where exists (select 1 from cron.job where jobname = 'ml-sauvegarde-hebdo');
select cron.schedule('ml-sauvegarde-hebdo', '0 3 * * 0', 'select public.ml_snapshot()');
select public.ml_snapshot();   -- première sauvegarde tout de suite
