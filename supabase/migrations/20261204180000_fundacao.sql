-- ~/2027 · Etapa 1 · Fundação
--
-- Perfil por conta e armazenamento privado de arquivos.
-- Regra geral do projeto: todo dado pertence a uma conta (auth.users) e só o
-- dono lê ou altera. O frontend usa apenas a chave pública; o isolamento é
-- garantido pelas políticas (RLS) abaixo, não pela interface.

-- ---------------------------------------------------------------------------
-- Utilitário: updated_at automático
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Perfis (1 linha por conta)
-- ---------------------------------------------------------------------------
create table public.profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  display_name text check (display_name is null or char_length(display_name) between 1 and 80),
  avatar_path  text check (avatar_path is null or char_length(avatar_path) <= 512),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

comment on table public.profiles is 'Perfil de cada conta do ~/2027. Criado automaticamente no cadastro.';
comment on column public.profiles.avatar_path is 'Caminho no bucket privado "avatares": <user_id>/<arquivo>.';

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

alter table public.profiles enable row level security;

-- Sem políticas de INSERT/DELETE: a linha nasce pelo gatilho abaixo e some com a conta.
create policy "profiles: dono lê"
  on public.profiles for select
  to authenticated
  using ((select auth.uid()) = id);

create policy "profiles: dono altera"
  on public.profiles for update
  to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

-- Privilégios mínimos: visitantes não acessam; contas só alteram campos editáveis.
revoke all on public.profiles from anon;
revoke insert, update, delete, truncate, references, trigger on public.profiles from authenticated;
grant select on public.profiles to authenticated;
grant update (display_name, avatar_path) on public.profiles to authenticated;

-- Cria o perfil quando uma conta nasce em auth.users.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    nullif(left(coalesce(new.raw_user_meta_data ->> 'display_name', split_part(coalesce(new.email, ''), '@', 1)), 80), '')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

revoke execute on function public.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Armazenamento privado
-- Convenção de caminho: <user_id>/<...>. A primeira pasta é sempre o dono.
-- Os metadados de pastas e arquivos (nomes, vínculos, favoritos) entram na
-- etapa 2, em tabelas próprias com identificadores estáveis.
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('arquivos', 'arquivos', false, 52428800, null),                                         -- 50 MB
  ('avatares', 'avatares', false, 5242880, array['image/jpeg', 'image/png', 'image/webp']) -- 5 MB
on conflict (id) do nothing;

create policy "storage: dono lê seus objetos"
  on storage.objects for select
  to authenticated
  using (
    bucket_id in ('arquivos', 'avatares')
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "storage: dono envia para sua pasta"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id in ('arquivos', 'avatares')
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "storage: dono altera seus objetos"
  on storage.objects for update
  to authenticated
  using (
    bucket_id in ('arquivos', 'avatares')
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id in ('arquivos', 'avatares')
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "storage: dono apaga seus objetos"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id in ('arquivos', 'avatares')
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
