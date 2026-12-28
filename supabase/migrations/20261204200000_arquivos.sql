-- ~/2027 · Etapa 2 · Arquivos
--
-- Pastas e arquivos pessoais. Regras garantidas no banco (a interface e o
-- terminal validam antes, mas a palavra final é daqui):
--   * cada linha pertence a uma conta (owner_id) e só o dono lê/altera (RLS);
--   * nomes válidos e únicos por pasta, sem diferenciar maiúsculas, e pastas e
--     arquivos dividem o mesmo espaço de nomes (como no Linux);
--   * uma pasta não pode ir para dentro dela mesma nem de uma descendente;
--   * pasta e destino pertencem sempre ao mesmo dono;
--   * o arquivo no Storage fica em <owner_id>/<file_id>: o caminho não muda ao
--     renomear ou mover, então vínculos (ex.: Estudos -> Arquivos) usam o id.
-- parent_id/folder_id nulos = raiz de ~/2027/arquivos.

-- ---------------------------------------------------------------------------
-- Nomes
-- ---------------------------------------------------------------------------
create or replace function public.is_valid_item_name(n text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select n is not null
    and n = btrim(n)
    and char_length(n) between 1 and 120
    and n not in ('.', '..')
    and strpos(n, '/') = 0
    and strpos(n, chr(92)) = 0          -- barra invertida
    and n !~ '[[:cntrl:]]'
$$;

-- ---------------------------------------------------------------------------
-- Pastas
-- ---------------------------------------------------------------------------
create table public.folders (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  parent_id   uuid,
  name        text not null,
  is_favorite boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint folders_owner_id_id_key unique (owner_id, id),
  constraint folders_parent_same_owner_fk foreign key (owner_id, parent_id)
    references public.folders (owner_id, id),  -- NO ACTION: bloqueia apagar pasta com conteúdo, mas permite a exclusão em cascata da conta
  constraint folders_name_valid check (public.is_valid_item_name(name)),
  constraint folders_not_own_parent check (parent_id is null or parent_id <> id)
);

comment on table public.folders is 'Pastas de ~/2027/arquivos. parent_id nulo = raiz.';

create unique index folders_unique_name_idx
  on public.folders (owner_id, coalesce(parent_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(name));
create index folders_owner_parent_idx on public.folders (owner_id, parent_id);

-- ---------------------------------------------------------------------------
-- Arquivos (metadados; o conteúdo fica no bucket privado "arquivos")
-- ---------------------------------------------------------------------------
create table public.files (
  id           uuid primary key default gen_random_uuid(),
  owner_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  folder_id    uuid,
  name         text not null,
  size_bytes   bigint not null default 0 check (size_bytes >= 0),
  mime_type    text check (mime_type is null or char_length(mime_type) <= 255),
  is_favorite  boolean not null default false,
  storage_path text generated always as (owner_id::text || '/' || id::text) stored,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint files_folder_same_owner_fk foreign key (owner_id, folder_id)
    references public.folders (owner_id, id),  -- NO ACTION: bloqueia apagar pasta com conteúdo, mas permite a exclusão em cascata da conta
  constraint files_name_valid check (public.is_valid_item_name(name))
);

comment on table public.files is 'Arquivos de ~/2027/arquivos. O conteúdo está em storage: arquivos/<storage_path>.';
comment on column public.files.storage_path is 'Fixo: <owner_id>/<id>. Não muda ao renomear ou mover.';

create unique index files_unique_name_idx
  on public.files (owner_id, coalesce(folder_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(name));
create index files_owner_folder_idx on public.files (owner_id, folder_id);
create index files_owner_favorite_idx on public.files (owner_id) where is_favorite;

-- ---------------------------------------------------------------------------
-- Gatilhos
-- ---------------------------------------------------------------------------
create trigger folders_set_updated_at
  before update on public.folders
  for each row execute function public.set_updated_at();

create trigger files_set_updated_at
  before update on public.files
  for each row execute function public.set_updated_at();

-- Nome já usado por outra pasta OU arquivo na mesma pasta?
create or replace function public.item_name_taken(
  p_owner uuid, p_parent uuid, p_name text, p_exclude uuid
)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
      select 1 from public.folders f
      where f.owner_id = p_owner
        and f.parent_id is not distinct from p_parent
        and lower(f.name) = lower(p_name)
        and f.id is distinct from p_exclude
    )
    or exists (
      select 1 from public.files x
      where x.owner_id = p_owner
        and x.folder_id is not distinct from p_parent
        and lower(x.name) = lower(p_name)
        and x.id is distinct from p_exclude
    )
$$;

create or replace function public.folders_before_write()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if public.item_name_taken(new.owner_id, new.parent_id, new.name, new.id) then
    raise exception 'nome_duplicado' using errcode = '23505',
      hint = 'Já existe um item com esse nome nesta pasta.';
  end if;

  if tg_op = 'UPDATE' and new.parent_id is not null
     and new.parent_id is distinct from old.parent_id then
    if exists (
      with recursive ancestors (id, parent_id) as (
        select f.id, f.parent_id from public.folders f where f.id = new.parent_id
        union all
        select f.id, f.parent_id from public.folders f join ancestors a on f.id = a.parent_id
      )
      select 1 from ancestors where id = new.id
    ) then
      raise exception 'pasta_ciclo' using errcode = '23514',
        hint = 'Uma pasta não pode ser movida para dentro dela mesma ou de uma subpasta.';
    end if;
  end if;

  return new;
end;
$$;

create trigger folders_before_write
  before insert or update of name, parent_id on public.folders
  for each row execute function public.folders_before_write();

create or replace function public.files_before_write()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if public.item_name_taken(new.owner_id, new.folder_id, new.name, new.id) then
    raise exception 'nome_duplicado' using errcode = '23505',
      hint = 'Já existe um item com esse nome nesta pasta.';
  end if;
  return new;
end;
$$;

create trigger files_before_write
  before insert or update of name, folder_id on public.files
  for each row execute function public.files_before_write();

-- ---------------------------------------------------------------------------
-- Acesso: só o dono
-- ---------------------------------------------------------------------------
alter table public.folders enable row level security;
alter table public.files enable row level security;

create policy "folders: dono lê" on public.folders for select to authenticated
  using ((select auth.uid()) = owner_id);
create policy "folders: dono cria" on public.folders for insert to authenticated
  with check ((select auth.uid()) = owner_id);
create policy "folders: dono altera" on public.folders for update to authenticated
  using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
create policy "folders: dono apaga" on public.folders for delete to authenticated
  using ((select auth.uid()) = owner_id);

create policy "files: dono lê" on public.files for select to authenticated
  using ((select auth.uid()) = owner_id);
create policy "files: dono cria" on public.files for insert to authenticated
  with check ((select auth.uid()) = owner_id);
create policy "files: dono altera" on public.files for update to authenticated
  using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
create policy "files: dono apaga" on public.files for delete to authenticated
  using ((select auth.uid()) = owner_id);

-- Privilégios por coluna: owner_id, storage_path e datas não são editáveis pela conta.
revoke all on public.folders, public.files from anon;
revoke all on public.folders, public.files from authenticated;
grant select, delete on public.folders, public.files to authenticated;
grant insert (parent_id, name, is_favorite), update (parent_id, name, is_favorite)
  on public.folders to authenticated;
grant insert (id, folder_id, name, size_bytes, mime_type, is_favorite),
      update (folder_id, name, is_favorite)
  on public.files to authenticated;

revoke execute on function public.item_name_taken(uuid, uuid, text, uuid) from public, anon;
grant execute on function public.item_name_taken(uuid, uuid, text, uuid) to authenticated;
