-- LIFE · Etapa 5: passos de uma meta
--
-- Só acrescenta: life_goals.next_step continua, com o primeiro passo em aberto.
-- Aplicar pelo repositório do Raiz (ver docs/BANCOS.md).

alter table public.life_goals add column steps jsonb not null default '[]'
  check (jsonb_typeof(steps) = 'array' and jsonb_array_length(steps) <= 60 and octet_length(steps::text) <= 40000);
comment on column public.life_goals.steps is 'LIFE: passos da meta, em ordem: [{id, text, done: data ou null}]. O de id "final" é o teste final.';
grant insert (steps), update (steps) on public.life_goals to authenticated;
