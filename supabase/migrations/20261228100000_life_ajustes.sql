-- LIFE · Etapa 9: Ajustes (nome e partes do painel)
--
-- Só acrescenta: como o LIFE chama a pessoa e quais áreas ela escondeu.
-- Esconder não apaga nada. Aplicar pela pasta do Raiz.

alter table public.life_settings
  add column display_name text check (display_name is null or char_length(btrim(display_name)) between 1 and 40),
  add column hidden text[] not null default '{}'
    check (hidden <@ array['hoje', 'metas', 'financeiro', 'habitos', 'saude', 'leituras', 'notas']);
comment on column public.life_settings.display_name is 'LIFE: nome mostrado no app; nulo = usa o da conta.';
comment on column public.life_settings.hidden is 'LIFE: áreas escondidas do menu e do Início.';
grant insert (display_name, hidden), update (display_name, hidden) on public.life_settings to authenticated;
