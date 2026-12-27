-- LIFE · Etapa 7: horário do sono (fui dormir / acordei)
--
-- Só acrescenta: guarda quando a pessoa foi dormir, além de quantos minutos.
-- As anotações antigas (só minutos) seguem valendo. Aplicar pela pasta do Raiz.

alter table public.life_days
  add column bed_time time;
comment on column public.life_days.bed_time is 'LIFE: horário em que foi dormir na noite que terminou neste dia (pode passar da meia-noite); nulo = não informado.';
grant insert (bed_time), update (bed_time) on public.life_days to authenticated;
