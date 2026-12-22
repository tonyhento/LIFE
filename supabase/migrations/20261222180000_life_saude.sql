-- LIFE · Etapa 3: Saúde ligada às tarefas e às metas, corridas e áreas novas
--
-- Só acrescenta: nada do Raiz muda e nenhum registro é alterado.
-- Aplicar pelo repositório do Raiz (ver docs/BANCOS.md).

-- ---------------------------------------------------------------------------
-- Áreas criadas pela pessoa: a coluna passa a aceitar o nome da área.
-- As de fábrica continuam com a chave de sempre ('treino' aparece como Saúde).
-- ---------------------------------------------------------------------------
alter table public.agenda_tasks drop constraint agenda_tasks_area_check,
  add constraint agenda_tasks_area_check check (area is null or char_length(btrim(area)) between 1 and 24);
alter table public.life_habits drop constraint life_habits_area_check,
  add constraint life_habits_area_check check (char_length(btrim(area)) between 1 and 24);
alter table public.life_goals drop constraint life_goals_area_check,
  add constraint life_goals_area_check check (char_length(btrim(area)) between 1 and 24);
alter table public.life_settings add column areas text[] not null default '{}' check (cardinality(areas) <= 30);
grant insert (areas), update (areas) on public.life_settings to authenticated;

-- ---------------------------------------------------------------------------
-- Tarefas e hábitos de saúde
-- ---------------------------------------------------------------------------
alter table public.agenda_tasks
  add column health text check (health is null or health in ('agua', 'treino', 'corrida', 'sono')),
  add column health_amount int check (health_amount is null or health_amount between 1 and 1000000),
  add column workout_id uuid,
  add constraint agenda_tasks_health_check1 check (health is not null or (health_amount is null and workout_id is null)),
  -- excluir o treino mantém a tarefa, sem o vínculo
  add constraint agenda_tasks_workout_fkey foreign key (owner_id, workout_id) references public.life_workouts (owner_id, id) on delete set null (workout_id);
comment on column public.agenda_tasks.health_amount is 'Previsto: ml (agua) ou metros (corrida).';
create index agenda_tasks_workout_idx on public.agenda_tasks (owner_id, workout_id) where workout_id is not null;
grant insert (health, health_amount, workout_id), update (health, health_amount, workout_id) on public.agenda_tasks to authenticated;

alter table public.life_habits add column health text check (health is null or health in ('agua', 'treino', 'corrida', 'sono'));
grant insert (health), update (health) on public.life_habits to authenticated;

-- ---------------------------------------------------------------------------
-- Corridas
-- ---------------------------------------------------------------------------
create table public.life_runs (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid not null default auth.uid() references auth.users (id) on delete cascade,
  day        date not null,
  meters     int not null check (meters between 1 and 1000000),
  seconds    int check (seconds is null or seconds between 1 and 360000),
  source     text check (source is null or char_length(source) <= 80),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on column public.life_runs.source is 'De onde veio: id da tarefa, "id do hábito|dia" ou nulo (anotada direto). Reabrir a tarefa apaga a corrida dela.';
create index life_runs_owner_idx on public.life_runs (owner_id, day desc);
create trigger life_runs_set_updated_at before update on public.life_runs for each row execute function public.set_updated_at();
alter table public.life_runs enable row level security;
create policy "life_runs: só o dono" on public.life_runs for all to authenticated
  using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
revoke all on public.life_runs from anon, authenticated;
grant select, delete on public.life_runs to authenticated;
grant insert (id, day, meters, seconds, source), update (day, meters, seconds, source) on public.life_runs to authenticated;

-- ---------------------------------------------------------------------------
-- Metas que se preenchem com os registros de saúde
-- ---------------------------------------------------------------------------
alter table public.life_goals drop constraint life_goals_source_check,
  add constraint life_goals_source_check check (source in ('manual', 'habito', 'livros', 'guardado', 'corrida', 'km', 'treinos', 'agua', 'sono'));
comment on column public.life_goals.source is 'De onde vem o andamento: manual (progress), habito, livros, guardado (cofrinhos), corrida (maior distância numa corrida, km), km (soma das corridas), treinos (dias com treino), agua e sono (dias em que a meta diária foi batida).';
