-- ~/2027 · Etapa 5 · Início e perfil
--
-- Perfil: frase curta e imagem opcional da vitrine (além do nome e da foto,
-- que já existiam). A vitrine fica num bucket privado próprio, com o mesmo
-- padrão de caminho <user_id>/<arquivo>.
--
-- Resumo do Início: a função home_summary LÊ os registros de Estudos e da
-- Agenda e devolve contagens e a experiência (XP). Nada é copiado; a regra do
-- XP é provisória e fica só nesta função.

-- ---------------------------------------------------------------------------
-- Perfil
-- ---------------------------------------------------------------------------
alter table public.profiles
  add column motto text check (motto is null or char_length(btrim(motto)) between 1 and 120),
  add column showcase_path text check (showcase_path is null or char_length(showcase_path) <= 512);

comment on column public.profiles.motto is 'Frase curta exibida abaixo do nome no Início.';
comment on column public.profiles.showcase_path is 'Imagem opcional da vitrine do Início: <user_id>/<arquivo> no bucket privado "vitrines".';

grant update (motto, showcase_path) on public.profiles to authenticated;

-- ---------------------------------------------------------------------------
-- Bucket privado da vitrine (até 10 MB; GIF permitido)
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('vitrines', 'vitrines', false, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
on conflict (id) do nothing;

create policy "vitrines: dono lê"
  on storage.objects for select
  to authenticated
  using (bucket_id = 'vitrines' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "vitrines: dono envia"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'vitrines' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "vitrines: dono altera"
  on storage.objects for update
  to authenticated
  using (bucket_id = 'vitrines' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'vitrines' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "vitrines: dono apaga"
  on storage.objects for delete
  to authenticated
  using (bucket_id = 'vitrines' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- ---------------------------------------------------------------------------
-- Resumo do Início
-- p_week_start: primeiro dia da semana (o site usa segunda-feira)
--
-- XP (provisório): 1 por minuto estudado em sessões concluídas
--                  + 10 por tarefa concluída
--                  + 5 por atividade de trilha concluída
-- O nível é calculado no site a partir do XP.
-- security invoker: cada conta só enxerga as próprias linhas (RLS).
-- ---------------------------------------------------------------------------
create or replace function public.home_summary(p_week_start date)
returns jsonb
language sql stable security invoker set search_path = ''
as $$
  with
  sess as (
    select track_id, scheduled_on, coalesce(done_minutes, 0) as minutes
      from public.study_sessions
     where status = 'concluida'
  ),
  week as (
    select track_id, sum(minutes)::int as minutes
      from sess
     where scheduled_on between p_week_start and p_week_start + 6
     group by track_id
  ),
  totals as (
    select
      (select coalesce(sum(minutes), 0)::int from sess) as minutes_total,
      (select count(*)::int from sess) as sessions_done,
      (select count(*)::int from public.agenda_tasks where done_at is not null) as tasks_done,
      (select count(*)::int from public.study_activities where done) as activities_done,
      (select count(*)::int from public.study_tracks where not archived) as tracks_active,
      (select coalesce(sum(minutes), 0)::int from week) as week_minutes
  )
  select jsonb_build_object(
    'member_since', (select created_at from public.profiles where id = (select auth.uid())),
    'minutes_total', t.minutes_total,
    'sessions_done', t.sessions_done,
    'tasks_done', t.tasks_done,
    'activities_done', t.activities_done,
    'tracks_active', t.tracks_active,
    'week_minutes', t.week_minutes,
    'xp', t.minutes_total + 10 * t.tasks_done + 5 * t.activities_done,
    'week_by_track', coalesce((select jsonb_object_agg(track_id, minutes) from week), '{}'::jsonb)
  )
  from totals t
$$;

comment on function public.home_summary(date) is
  'Resumo do Início (contagens e XP) lido de Estudos e Agenda. Regra do XP provisória.';

revoke execute on function public.home_summary(date) from public, anon;
grant execute on function public.home_summary(date) to authenticated;
