-- LIFE · Etapa 2: Metas, Saúde, Leituras e Notas
--
-- Só acrescenta: nada do Raiz nem da etapa 1 muda. O Dinheiro não precisa de
-- migração (usa as tabelas e funções fin_* do Raiz).
-- Aplicar pelo repositório do Raiz (ver docs/BANCOS.md).

-- ---------------------------------------------------------------------------
-- Metas
-- ---------------------------------------------------------------------------
create table public.life_goals (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title      text not null check (char_length(btrim(title)) between 1 and 120),
  area       text not null default 'pessoal' check (area in ('trabalho', 'estudo', 'treino', 'casa', 'leitura', 'pessoal', 'dinheiro')),
  source     text not null default 'manual' check (source in ('manual', 'habito', 'livros', 'guardado')),
  habit_id   uuid,
  unit       text not null default '' check (char_length(unit) <= 24),
  target     numeric(14, 2) not null check (target > 0),
  progress   numeric(14, 2) not null default 0 check (progress >= 0),
  starts_on  date not null,
  due_on     date not null,
  next_step  text check (next_step is null or char_length(next_step) <= 160),
  archived   boolean not null default false,
  position   int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (due_on > starts_on),
  -- excluir o hábito mantém a meta, sem o vínculo
  foreign key (owner_id, habit_id) references public.life_habits (owner_id, id) on delete set null (habit_id)
);
comment on column public.life_goals.source is 'De onde vem o andamento: manual (progress), habito (registros do hábito), livros (lidos no período) ou guardado (cofrinhos do Financeiro).';
create index life_goals_owner_idx on public.life_goals (owner_id, archived, position);
create index life_goals_habit_idx on public.life_goals (owner_id, habit_id) where habit_id is not null;

-- ---------------------------------------------------------------------------
-- Saúde: sono e refeições do dia, treinos montados
-- ---------------------------------------------------------------------------
create table public.life_days (
  owner_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  day           date not null,
  sleep_minutes int check (sleep_minutes is null or sleep_minutes between 0 and 1440),
  meals         text[] not null default '{}' check (cardinality(meals) <= 10),
  updated_at    timestamptz not null default now(),
  primary key (owner_id, day)
);
comment on column public.life_days.sleep_minutes is 'Sono da noite que terminou neste dia.';

create table public.life_workouts (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name       text not null check (char_length(btrim(name)) between 1 and 80),
  exercises  text[] not null default '{}' check (cardinality(exercises) between 1 and 40),
  weekdays   smallint[] not null default '{}' check (weekdays <@ array[0, 1, 2, 3, 4, 5, 6]::smallint[] and cardinality(weekdays) <= 7),
  habit_id   uuid,
  archived   boolean not null default false,
  position   int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, id),
  foreign key (owner_id, habit_id) references public.life_habits (owner_id, id) on delete set null (habit_id)
);
comment on column public.life_workouts.habit_id is 'Hábito marcado quando o treino é concluído (opcional).';
create index life_workouts_owner_idx on public.life_workouts (owner_id, archived, position);
create index life_workouts_habit_idx on public.life_workouts (owner_id, habit_id) where habit_id is not null;

create table public.life_workout_logs (
  workout_id uuid not null,
  owner_id   uuid not null default auth.uid() references auth.users (id) on delete cascade,
  logged_on  date not null,
  done       text[] not null default '{}' check (cardinality(done) <= 40),
  completed  boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (workout_id, logged_on),
  foreign key (owner_id, workout_id) references public.life_workouts (owner_id, id) on delete cascade
);
create index life_workout_logs_owner_idx on public.life_workout_logs (owner_id, logged_on);

-- ---------------------------------------------------------------------------
-- Leituras e notas
-- ---------------------------------------------------------------------------
create table public.life_books (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title       text not null check (char_length(btrim(title)) between 1 and 160),
  author      text check (author is null or char_length(author) <= 120),
  pages       int check (pages is null or pages between 1 and 20000),
  page        int not null default 0 check (page between 0 and 20000),
  status      text not null default 'lendo' check (status in ('quero', 'lendo', 'lido')),
  finished_on date,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  check (pages is null or page <= pages),
  check ((status = 'lido') = (finished_on is not null))
);
create index life_books_owner_idx on public.life_books (owner_id, status);

create table public.life_notes (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title      text not null default '' check (char_length(title) <= 160),
  body       text not null default '' check (char_length(body) <= 100000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index life_notes_owner_idx on public.life_notes (owner_id, updated_at desc);

-- ---------------------------------------------------------------------------
-- Preferências novas
-- ---------------------------------------------------------------------------
alter table public.life_settings
  add column sleep_goal_minutes int not null default 480 check (sleep_goal_minutes between 240 and 720),
  add column meals text[] not null default array['Café da manhã', 'Almoço', 'Lanche', 'Jantar'] check (cardinality(meals) <= 10),
  add column books_goal int not null default 12 check (books_goal between 1 and 365);
grant insert (sleep_goal_minutes, meals, books_goal), update (sleep_goal_minutes, meals, books_goal) on public.life_settings to authenticated;

do $$
declare t text;
begin
  foreach t in array array['life_goals', 'life_days', 'life_workouts', 'life_books', 'life_notes']
  loop
    execute format('create trigger %I before update on public.%I for each row execute function public.set_updated_at()',
                   t || '_set_updated_at', t);
  end loop;

  -- Acesso: só o dono
  foreach t in array array['life_goals', 'life_days', 'life_workouts', 'life_workout_logs', 'life_books', 'life_notes']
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

-- owner_id e carimbos de data ficam com o banco.
grant insert (id, title, area, source, habit_id, unit, target, progress, starts_on, due_on, next_step, archived, position),
      update (title, area, source, habit_id, unit, target, progress, starts_on, due_on, next_step, archived, position) on public.life_goals to authenticated;
grant insert (day, sleep_minutes, meals), update (day, sleep_minutes, meals) on public.life_days to authenticated;
grant insert (id, name, exercises, weekdays, habit_id, archived, position), update (name, exercises, weekdays, habit_id, archived, position) on public.life_workouts to authenticated;
grant insert (workout_id, logged_on, done, completed), update (workout_id, logged_on, done, completed) on public.life_workout_logs to authenticated;
grant insert (id, title, author, pages, page, status, finished_on), update (title, author, pages, page, status, finished_on) on public.life_books to authenticated;
grant insert (id, title, body), update (title, body) on public.life_notes to authenticated;
