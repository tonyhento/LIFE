-- LIFE · Etapa 4: horário de um hábito ou rotina só num dia
--
-- Só acrescenta: o horário padrão continua em life_habits.start_time.
-- Aplicar pelo repositório do Raiz (ver docs/BANCOS.md).

create table public.life_habit_times (
  habit_id   uuid not null,
  owner_id   uuid not null default auth.uid() references auth.users (id) on delete cascade,
  day        date not null,
  start_time time not null,
  created_at timestamptz not null default now(),
  primary key (habit_id, day),
  -- chave composta: impossível mudar o horário do hábito de outra conta
  foreign key (owner_id, habit_id) references public.life_habits (owner_id, id) on delete cascade
);
comment on table public.life_habit_times is 'LIFE: horário diferente do padrão, valendo só naquele dia.';
create index life_habit_times_owner_idx on public.life_habit_times (owner_id, day);
alter table public.life_habit_times enable row level security;
create policy "life_habit_times: só o dono" on public.life_habit_times for all to authenticated
  using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
revoke all on public.life_habit_times from anon, authenticated;
grant select, delete on public.life_habit_times to authenticated;
-- gravar de novo o mesmo dia troca o horário (upsert), por isso o update cobre a chave
grant insert (habit_id, day, start_time), update (habit_id, day, start_time) on public.life_habit_times to authenticated;
