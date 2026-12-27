-- LIFE · Etapa 8: motivo de um hábito pulado
--
-- Só acrescenta: um texto curto e opcional no registro do dia. Os registros
-- que já existem ficam sem motivo. Aplicar pela pasta do Raiz.

alter table public.life_habit_logs
  add column note text,
  add constraint life_habit_logs_note_check
    check (note is null or (status = 'pulado' and char_length(btrim(note)) between 1 and 120));
comment on column public.life_habit_logs.note is 'LIFE: por que o hábito foi pulado neste dia; nulo = não informado.';
grant insert (note), update (note) on public.life_habit_logs to authenticated;
