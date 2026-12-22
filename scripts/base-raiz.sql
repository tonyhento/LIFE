-- Recorte do Raiz usado SÓ nos testes locais (npm run db:verificar). Não aplicar em banco nenhum.
create or replace function public.set_updated_at() returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at = now(); return new; end; $$;
create table public.agenda_tasks (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 160),
  notes text check (notes is null or char_length(notes) <= 2000),
  due_on date, due_time time, done_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  check (due_time is null or due_on is not null)
);
alter table public.agenda_tasks enable row level security;
create policy "agenda_tasks: só o dono" on public.agenda_tasks for all to authenticated
  using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
revoke all on public.agenda_tasks from anon, authenticated;
grant select, delete on public.agenda_tasks to authenticated;
grant insert (title, notes, due_on, due_time, done_at), update (title, notes, due_on, due_time, done_at) on public.agenda_tasks to authenticated;
