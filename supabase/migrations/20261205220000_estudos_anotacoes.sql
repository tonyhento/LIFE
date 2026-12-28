-- ~/2027 — Estudos: anotações por trilha
--
-- Texto livre sobre a matéria/conteúdo, editado na página da trilha ou pelo
-- terminal (`nano <nome>` dentro de ~/2027/estudos/<trilha>). Título único por
-- trilha, sem diferenciar maiúsculas. Apagar a trilha apaga as anotações.

create table public.study_notes (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid not null default auth.uid() references auth.users (id) on delete cascade,
  track_id   uuid not null,
  title      text not null check (char_length(btrim(title)) between 1 and 80 and title !~ '[/\\]'),
  body       text not null default '' check (char_length(body) <= 100000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (owner_id, track_id) references public.study_tracks (owner_id, id) on delete cascade
);
comment on table public.study_notes is 'Anotações de uma trilha de estudo (texto puro, até 100 mil caracteres).';
create unique index study_notes_title_idx on public.study_notes (owner_id, track_id, lower(btrim(title)));
create index study_notes_track_idx on public.study_notes (owner_id, track_id, updated_at desc);

create trigger study_notes_set_updated_at before update on public.study_notes
  for each row execute function public.set_updated_at();

alter table public.study_notes enable row level security;
create policy "study_notes: só o dono" on public.study_notes for all to authenticated
  using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
revoke all on public.study_notes from anon;
revoke all on public.study_notes from authenticated;
grant select, delete on public.study_notes to authenticated;
grant insert (track_id, title, body), update (title, body) on public.study_notes to authenticated;
