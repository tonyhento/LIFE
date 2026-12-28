-- ~/2027 — Etapa 4: Estudos e Agenda
--
-- Estudos: trilhas, atividades, materiais (vínculo com Arquivos pelo id do
-- arquivo, que não muda ao renomear ou mover) e sessões (agendadas,
-- concluídas ou canceladas).
-- Agenda: tarefas próprias + função agenda_items, que LÊ os registros de
-- origem (tarefas, sessões, faturas, lançamentos e recorrências do Financeiro).
-- Nada é copiado para a Agenda: reagendar ou cancelar uma sessão muda a
-- própria sessão, e a Agenda mostra sempre um único compromisso por origem.

-- Arquivos: chave composta para o vínculo "mesmo dono" (owner_id, id).
alter table public.files add constraint files_owner_id_id_key unique (owner_id, id);

-- ---------------------------------------------------------------------------
-- Estudos
-- ---------------------------------------------------------------------------
create table public.study_tracks (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name        text not null check (char_length(btrim(name)) between 1 and 60 and name !~ '[/\\]'),
  description text check (description is null or char_length(description) <= 500),
  archived    boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (owner_id, id)
);
comment on table public.study_tracks is 'Trilhas de estudo (ex.: Programação, Inglês). Nome único por conta, sem diferenciar maiúsculas.';
create unique index study_tracks_name_idx on public.study_tracks (owner_id, lower(btrim(name)));

create table public.study_activities (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid not null default auth.uid() references auth.users (id) on delete cascade,
  track_id   uuid not null,
  title      text not null check (char_length(btrim(title)) between 1 and 120),
  notes      text check (notes is null or char_length(notes) <= 2000),
  done       boolean not null default false,
  done_at    timestamptz,
  position   int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, id),
  foreign key (owner_id, track_id) references public.study_tracks (owner_id, id) on delete cascade
);
create index study_activities_track_idx on public.study_activities (owner_id, track_id, position);

create table public.study_materials (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  track_id    uuid not null,
  activity_id uuid,
  file_id     uuid not null,
  note        text check (note is null or char_length(note) <= 300),
  created_at  timestamptz not null default now(),
  foreign key (owner_id, track_id) references public.study_tracks (owner_id, id) on delete cascade,
  foreign key (owner_id, activity_id) references public.study_activities (owner_id, id) on delete set null (activity_id),
  -- Vínculo pelo id: renomear ou mover o arquivo não quebra; excluir o arquivo remove o vínculo.
  foreign key (owner_id, file_id) references public.files (owner_id, id) on delete cascade
);
comment on table public.study_materials is 'Materiais de Arquivos vinculados a uma trilha (e, opcionalmente, a uma atividade).';
create unique index study_materials_unique_idx on public.study_materials (owner_id, track_id, file_id);
create index study_materials_file_idx on public.study_materials (owner_id, file_id);

create table public.study_sessions (
  id               uuid primary key default gen_random_uuid(),
  owner_id         uuid not null default auth.uid() references auth.users (id) on delete cascade,
  track_id         uuid not null,
  activity_id      uuid,
  scheduled_on     date not null,
  start_time       time,
  duration_minutes int not null default 60 check (duration_minutes between 5 and 720),
  status           text not null default 'agendada' check (status in ('agendada', 'concluida', 'cancelada')),
  done_minutes     int check (done_minutes is null or done_minutes between 1 and 720),
  notes            text check (notes is null or char_length(notes) <= 2000),
  completed_at     timestamptz,
  cancelled_at     timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  foreign key (owner_id, track_id) references public.study_tracks (owner_id, id) on delete cascade,
  foreign key (owner_id, activity_id) references public.study_activities (owner_id, id) on delete set null (activity_id)
);
comment on table public.study_sessions is 'Sessões de estudo. Data e hora de calendário (sem fuso). Reagendar/cancelar altera a própria linha.';
create index study_sessions_date_idx on public.study_sessions (owner_id, scheduled_on, start_time);
create index study_sessions_track_idx on public.study_sessions (owner_id, track_id, scheduled_on);
-- Evita duas sessões agendadas da mesma trilha no mesmo horário (ex.: clique duplo).
create unique index study_sessions_no_dup_idx
  on public.study_sessions (owner_id, track_id, scheduled_on, coalesce(start_time, '23:59:59'::time))
  where status = 'agendada';

-- Situação da sessão: carimbos de data coerentes e minutos só em concluídas.
create or replace function public.study_sessions_before_write()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if new.status = 'concluida' then
    new.completed_at := coalesce(case when tg_op = 'UPDATE' and old.status = 'concluida' then old.completed_at end, now());
    new.cancelled_at := null;
    new.done_minutes := coalesce(new.done_minutes, new.duration_minutes);
  elsif new.status = 'cancelada' then
    new.cancelled_at := coalesce(case when tg_op = 'UPDATE' and old.status = 'cancelada' then old.cancelled_at end, now());
    new.completed_at := null;
    new.done_minutes := null;
  else
    new.completed_at := null;
    new.cancelled_at := null;
    new.done_minutes := null;
  end if;
  return new;
end;
$$;
create trigger study_sessions_before_write before insert or update on public.study_sessions
  for each row execute function public.study_sessions_before_write();

create or replace function public.study_activities_before_write()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if new.done and (tg_op = 'INSERT' or not old.done) then
    new.done_at := now();
  elsif not new.done then
    new.done_at := null;
  end if;
  return new;
end;
$$;
create trigger study_activities_before_write before insert or update on public.study_activities
  for each row execute function public.study_activities_before_write();

-- ---------------------------------------------------------------------------
-- Agenda: tarefas
-- ---------------------------------------------------------------------------
create table public.agenda_tasks (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title      text not null check (char_length(btrim(title)) between 1 and 160),
  notes      text check (notes is null or char_length(notes) <= 2000),
  due_on     date,
  due_time   time,
  done_at    timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (due_time is null or due_on is not null)
);
comment on table public.agenda_tasks is 'Tarefas com prazo opcional (data de calendário) e conclusão.';
create index agenda_tasks_due_idx on public.agenda_tasks (owner_id, due_on);

-- updated_at automático
do $$
declare t text;
begin
  foreach t in array array['study_tracks', 'study_activities', 'study_sessions', 'agenda_tasks']
  loop
    execute format('create trigger %I before update on public.%I for each row execute function public.set_updated_at()',
                   t || '_set_updated_at', t);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Acesso: só o dono
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['study_tracks', 'study_activities', 'study_materials', 'study_sessions', 'agenda_tasks']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for all to authenticated
                      using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id)',
                   t || ': só o dono', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('revoke all on public.%I from authenticated', t);
    execute format('grant select, delete on public.%I to authenticated', t);
  end loop;
end;
$$;

-- Colunas que a conta pode gravar (owner_id, carimbos e datas de controle ficam com o banco).
grant insert (name, description, archived), update (name, description, archived) on public.study_tracks to authenticated;
grant insert (track_id, title, notes, done, position), update (title, notes, done, position) on public.study_activities to authenticated;
grant insert (track_id, activity_id, file_id, note), update (activity_id, note) on public.study_materials to authenticated;
grant insert (track_id, activity_id, scheduled_on, start_time, duration_minutes, status, done_minutes, notes),
      update (activity_id, scheduled_on, start_time, duration_minutes, status, done_minutes, notes)
   on public.study_sessions to authenticated;
grant insert (title, notes, due_on, due_time, done_at), update (title, notes, due_on, due_time, done_at)
   on public.agenda_tasks to authenticated;

-- ---------------------------------------------------------------------------
-- Agenda: compromissos de todas as origens, lidos na hora
-- ---------------------------------------------------------------------------
-- source: tarefa | sessao | fatura | lancamento | recorrencia
-- source_id: id do registro de origem (a tela leva até ele)
-- title: na sessão, "trilha · atividade"
-- ref_id: trilha da sessão / cartão da fatura (para montar o link)
-- overdue: em aberto com data anterior a p_today (incluído quando p_from <= p_today)
-- Financeiro: faturas com valor em aberto (vencimento), despesas pendentes ou
-- agendadas e recorrências de despesa em conta ainda não pagas.
create or replace function public.agenda_items(p_from date, p_to date, p_today date)
returns table (
  source text, source_id uuid, item_date date, item_time time, title text, detail text,
  status text, overdue boolean, amount_cents bigint, ref_id uuid, ref_month date
)
language sql stable set search_path = ''
as $$
  with params as (
    select p_from as d0,
           least(p_to, p_from + 92) as d1,
           p_today as today,
           (p_from <= p_today) as with_overdue
  ),
  -- tarefas
  tasks as (
    select 'tarefa'::text, t.id, t.due_on, t.due_time, t.title,
           t.notes,
           case when t.done_at is not null then 'concluida' else 'aberta' end,
           (t.done_at is null and t.due_on < pr.today), null::bigint, null::uuid, null::date
      from public.agenda_tasks t, params pr
     where t.due_on between pr.d0 and pr.d1
        or (pr.with_overdue and t.done_at is null and t.due_on < pr.d0)
  ),
  -- sessões de estudo (canceladas não aparecem)
  sessions as (
    select 'sessao'::text, s.id, s.scheduled_on, s.start_time,
           tr.name || coalesce(' · ' || a.title, ''),
           s.duration_minutes || ' min' || coalesce(' · ' || s.notes, ''),
           s.status,
           (s.status = 'agendada' and s.scheduled_on < pr.today), null::bigint, s.track_id, null::date
      from public.study_sessions s
      join public.study_tracks tr on tr.id = s.track_id
      left join public.study_activities a on a.id = s.activity_id
      cross join params pr
     where s.status <> 'cancelada'
       and (s.scheduled_on between pr.d0 and pr.d1
            or (pr.with_overdue and s.status = 'agendada' and s.scheduled_on < pr.d0))
  ),
  -- faturas em aberto, no vencimento
  invoices as (
    select 'fatura'::text, null::uuid, i.due_date, null::time,
           'Fatura ' || i.card_name,
           'vence em ' || to_char(i.due_date, 'DD/MM/YYYY'),
           case when i.paid_cents > 0 then 'parcial' else 'aberta' end,
           (i.due_date < pr.today), i.open_cents, i.card_id, i.invoice_month
      from params pr,
           public.fin_invoices(public.fin_month(least(pr.d0, pr.today) - 365), public.fin_month(pr.d1)) i
     where i.open_cents > 0
       and (i.due_date between pr.d0 and pr.d1 or (pr.with_overdue and i.due_date < pr.d0))
  ),
  -- despesas pendentes ou agendadas (data futura), fora de recorrências
  expenses as (
    select 'lancamento'::text, t.id, t.occurred_on, null::time,
           coalesce(t.description, 'Despesa'),
           case when t.status = 'pendente' then 'pendente' else 'agendada' end,
           case when t.status = 'pendente' then 'pendente' else 'agendado' end,
           (t.status = 'pendente' and t.occurred_on < pr.today), t.amount_cents, t.account_id, null::date
      from public.fin_transactions t, params pr
     where t.kind = 'despesa' and t.recurrence_id is null
       and (t.status = 'pendente' or t.occurred_on > pr.today)
       and (t.occurred_on between pr.d0 and pr.d1
            or (pr.with_overdue and t.status = 'pendente' and t.occurred_on < pr.d0))
  ),
  -- recorrências de despesa em conta ainda não pagas (mês corrente em diante)
  rec as (
    select 'recorrencia'::text as source, p.source_id,
           public.fin_day_in_month(p.occurrence_month, r.day_of_month) as due, null::time as due_time,
           p.description, p.detail, p.status,
           (public.fin_day_in_month(p.occurrence_month, r.day_of_month) < pr.today) as late,
           p.open_cents, null::uuid as ref_id, p.occurrence_month
      from params pr
      cross join lateral public.fin_projection_items(
             public.fin_month(least(pr.d0, pr.today)),
             ((extract(year from pr.d1) * 12 + extract(month from pr.d1))
              - (extract(year from least(pr.d0, pr.today)) * 12 + extract(month from least(pr.d0, pr.today))))::int + 1,
             pr.today) p
      join public.fin_recurrences r on r.id = p.source_id
     where p.source = 'recorrencia' and p.kind = 'despesa' and p.invoice_key is null
       and p.status in ('pendente', 'estimado', 'agendado') and p.open_cents > 0
  ),
  rec_in as (
    select r.* from rec r, params pr
     where r.due between pr.d0 and pr.d1
        or (pr.with_overdue and r.due < pr.d0 and r.status <> 'agendado')
  ),
  all_items as (
    select * from tasks
    union all select * from sessions
    union all select * from invoices
    union all select * from expenses
    union all select * from rec_in
  )
  select * from all_items
   order by 8 desc, 3, 4 nulls last, 5
$$;

revoke execute on function public.agenda_items(date, date, date) from public, anon;
grant execute on function public.agenda_items(date, date, date) to authenticated;
