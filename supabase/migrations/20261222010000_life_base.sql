-- LIFE · Etapa 1: base
--
-- O LIFE usa o MESMO banco e as MESMAS contas do Raiz.
-- 1) agenda_tasks (do Raiz) ganha colunas opcionais. O Raiz continua igual:
--    ele grava só as colunas dele e as novas têm valor padrão.
-- 2) Tabelas novas com prefixo life_, visíveis só para o dono (RLS).
-- Aplicar pelo repositório do Raiz, que guarda o histórico de migrações (ver README).

-- ---------------------------------------------------------------------------
-- Tarefas: tamanho da fatia, área, foco e adiamentos
-- ---------------------------------------------------------------------------
alter table public.agenda_tasks
  add column duration_minutes int check (duration_minutes is null or duration_minutes between 5 and 1440),
  add column area text check (area is null or area in ('trabalho', 'estudo', 'treino', 'casa', 'leitura', 'pessoal')),
  add column focus_minutes int not null default 0 check (focus_minutes between 0 and 100000),
  add column postponed int not null default 0 check (postponed between 0 and 10000);

-- O id nasce no aparelho: reenviar a mesma tarefa depois de uma falha não duplica.
grant insert (id, duration_minutes, area, focus_minutes, postponed),
      update (duration_minutes, area, focus_minutes, postponed)
   on public.agenda_tasks to authenticated;

-- ---------------------------------------------------------------------------
-- Hábitos e rotinas
-- ---------------------------------------------------------------------------
create table public.life_habits (
  id               uuid primary key default gen_random_uuid(),
  owner_id         uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind             text not null default 'habito' check (kind in ('habito', 'rotina')),
  name             text not null check (char_length(btrim(name)) between 1 and 80),
  area             text not null default 'pessoal' check (area in ('trabalho', 'estudo', 'treino', 'casa', 'leitura', 'pessoal')),
  weekly_goal      int not null default 7 check (weekly_goal between 1 and 7),
  weekdays         smallint[] not null default '{}' check (weekdays <@ array[0, 1, 2, 3, 4, 5, 6]::smallint[] and cardinality(weekdays) <= 7),
  start_time       time,
  duration_minutes int check (duration_minutes is null or duration_minutes between 5 and 1440),
  starts_on        date not null default current_date,
  archived         boolean not null default false,
  position         int not null default 0,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (owner_id, id),
  -- rotina só existe em dias marcados; horário também precisa de dia
  check (kind = 'habito' or cardinality(weekdays) > 0),
  check (start_time is null or cardinality(weekdays) > 0)
);
comment on table public.life_habits is 'LIFE: regras que se repetem. habito conta nos círculos; rotina só ocupa o dia.';
comment on column public.life_habits.weekdays is '0 = domingo … 6 = sábado. Vazio = sem dia certo (só a meta semanal).';
create index life_habits_owner_idx on public.life_habits (owner_id, archived, position);

create table public.life_habit_logs (
  habit_id   uuid not null,
  owner_id   uuid not null default auth.uid() references auth.users (id) on delete cascade,
  logged_on  date not null,
  status     text not null default 'feito' check (status in ('feito', 'pulado')),
  created_at timestamptz not null default now(),
  primary key (habit_id, logged_on),
  -- chave composta: impossível registrar no hábito de outra conta
  foreign key (owner_id, habit_id) references public.life_habits (owner_id, id) on delete cascade
);
create index life_habit_logs_owner_idx on public.life_habit_logs (owner_id, logged_on);

-- ---------------------------------------------------------------------------
-- Água e preferências
-- ---------------------------------------------------------------------------
create table public.life_water (
  owner_id   uuid not null default auth.uid() references auth.users (id) on delete cascade,
  day        date not null,
  ml         int not null check (ml between 0 and 20000),
  updated_at timestamptz not null default now(),
  primary key (owner_id, day)
);

create table public.life_settings (
  owner_id      uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  wake_time     time not null default '06:30',
  sleep_time    time not null default '23:00',
  water_goal_ml int not null default 2000 check (water_goal_ml between 250 and 10000),
  updated_at    timestamptz not null default now()
);

do $$
declare t text;
begin
  foreach t in array array['life_habits', 'life_water', 'life_settings']
  loop
    execute format('create trigger %I before update on public.%I for each row execute function public.set_updated_at()',
                   t || '_set_updated_at', t);
  end loop;

  -- Acesso: só o dono
  foreach t in array array['life_habits', 'life_habit_logs', 'life_water', 'life_settings']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for all to authenticated
                      using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id)',
                   t || ': só o dono', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, delete on public.%I to authenticated', t);
  end loop;
end;
$$;

-- owner_id e carimbos de data ficam com o banco: a conta não consegue gravá-los.
grant insert (id, kind, name, area, weekly_goal, weekdays, start_time, duration_minutes, starts_on, archived, position),
      update (kind, name, area, weekly_goal, weekdays, start_time, duration_minutes, starts_on, archived, position)
   on public.life_habits to authenticated;
grant insert (habit_id, logged_on, status), update (habit_id, logged_on, status) on public.life_habit_logs to authenticated;
grant insert (day, ml), update (day, ml) on public.life_water to authenticated;
grant insert (wake_time, sleep_time, water_goal_ml), update (wake_time, sleep_time, water_goal_ml) on public.life_settings to authenticated;
