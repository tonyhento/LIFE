-- LIFE · Etapa 6: notas dentro de notas
--
-- Só acrescenta: as notas que já existem continuam fora de qualquer outra.
-- Aplicar pelo repositório do Raiz (ver docs/BANCOS.md).

alter table public.life_notes
  add constraint life_notes_owner_key unique (owner_id, id),
  add column parent_id uuid,
  add constraint life_notes_parent_check check (parent_id is null or parent_id <> id),
  -- a de cima é sempre da mesma conta; excluí-la solta as de dentro, sem apagar nada
  add constraint life_notes_parent_fkey foreign key (owner_id, parent_id) references public.life_notes (owner_id, id) on delete set null (parent_id);
comment on column public.life_notes.parent_id is 'LIFE: nota em que esta fica dentro; nulo = no primeiro nível.';
create index life_notes_parent_idx on public.life_notes (owner_id, parent_id) where parent_id is not null;
grant insert (parent_id), update (parent_id) on public.life_notes to authenticated;
