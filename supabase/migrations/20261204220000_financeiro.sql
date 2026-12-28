-- ~/2027 · Etapa 3 · Financeiro
--
-- Regras centrais (os cálculos ficam aqui, em funções SQL, e o app só exibe):
--   * valores em centavos (bigint); datas de calendário (date);
--   * saldo da conta = saldo inicial (no FIM do dia de referência) + movimentos
--     efetivados com data posterior à referência e até "hoje";
--   * transferência = UMA linha (conta de origem -> conta de destino): atualiza as
--     duas contas na mesma operação e não conta como despesa;
--   * compra no cartão gera parcelas; cada parcela entra no MÊS DE VENCIMENTO da
--     fatura; a despesa é a parcela. Pagar a fatura só movimenta a conta pagadora
--     e reduz o valor em aberto (não é despesa, não duplica);
--   * guardar/resgatar em cofrinho e aportar/resgatar investimento são
--     movimentações internas: não são despesas. Cofrinho "dentro da conta"
--     (reserva) reduz o disponível e preserva o saldo bruto;
--   * projeção mês a mês distingue confirmado, pendente e estimado;
--   * origem + identificador externo preparados para Open Finance (deduplicação).
-- Tudo isolado por conta (owner_id + RLS). Chaves estrangeiras compostas
-- (owner_id, id) impedem apontar para registros de outra conta.

-- ---------------------------------------------------------------------------
-- Utilitários
-- ---------------------------------------------------------------------------
create or replace function public.fin_month(d date)
returns date language sql immutable set search_path = ''
as $$ select date_trunc('month', d)::date $$;

-- Dia `d` do mês de `m`, limitado ao último dia (ex.: 31 em fevereiro -> 28/29).
create or replace function public.fin_day_in_month(m date, d int)
returns date language sql immutable set search_path = ''
as $$
  select date_trunc('month', m)::date
    + (least(d, extract(day from (date_trunc('month', m) + interval '1 month - 1 day'))::int) - 1)
$$;

create or replace function public.fin_keep_owner()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if new.owner_id is distinct from old.owner_id then
    raise exception 'dono_imutavel' using errcode = '42501';
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Contas
-- ---------------------------------------------------------------------------
create table public.fin_accounts (
  id                    uuid primary key default gen_random_uuid(),
  owner_id              uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name                  text not null check (char_length(btrim(name)) between 1 and 60),
  bank                  text not null check (char_length(btrim(bank)) between 1 and 60),
  initial_balance_cents bigint not null default 0,
  reference_date        date not null default current_date,
  archived              boolean not null default false,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  unique (owner_id, id)
);
comment on column public.fin_accounts.initial_balance_cents is 'Saldo no FIM do dia reference_date.';
create unique index fin_accounts_name_idx on public.fin_accounts (owner_id, lower(btrim(name)));

-- ---------------------------------------------------------------------------
-- Cartões
-- ---------------------------------------------------------------------------
create table public.fin_cards (
  id                 uuid primary key default gen_random_uuid(),
  owner_id           uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name               text not null check (char_length(btrim(name)) between 1 and 60),
  bank               text not null check (char_length(btrim(bank)) between 1 and 60),
  closing_day        smallint not null check (closing_day between 1 and 31),
  due_day            smallint not null check (due_day between 1 and 31),
  limit_cents        bigint check (limit_cents is null or limit_cents > 0),
  payment_account_id uuid,
  archived           boolean not null default false,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (owner_id, id),
  foreign key (owner_id, payment_account_id) references public.fin_accounts (owner_id, id)
);
create unique index fin_cards_name_idx on public.fin_cards (owner_id, lower(btrim(name)));

-- ---------------------------------------------------------------------------
-- Cofrinhos (account_id preenchido = reserva dentro daquela conta)
-- ---------------------------------------------------------------------------
create table public.fin_piggy_banks (
  id                    uuid primary key default gen_random_uuid(),
  owner_id              uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name                  text not null check (char_length(btrim(name)) between 1 and 60),
  account_id            uuid,
  goal_cents            bigint check (goal_cents is null or goal_cents > 0),
  goal_date             date,
  monthly_plan_cents    bigint not null default 0 check (monthly_plan_cents >= 0),
  initial_balance_cents bigint not null default 0 check (initial_balance_cents >= 0),
  reference_date        date not null default current_date,
  archived              boolean not null default false,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  unique (owner_id, id),
  foreign key (owner_id, account_id) references public.fin_accounts (owner_id, id)
);
comment on column public.fin_piggy_banks.account_id is 'Se preenchido, o cofrinho é uma reserva dentro desta conta.';
comment on column public.fin_piggy_banks.monthly_plan_cents is 'Aporte mensal planejado (entra na projeção).';
create unique index fin_piggy_banks_name_idx on public.fin_piggy_banks (owner_id, lower(btrim(name)));

-- ---------------------------------------------------------------------------
-- Investimentos (posição atualizada manualmente)
-- ---------------------------------------------------------------------------
create table public.fin_investments (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name        text not null check (char_length(btrim(name)) between 1 and 60),
  institution text check (institution is null or char_length(institution) <= 60),
  archived    boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (owner_id, id)
);
create unique index fin_investments_name_idx on public.fin_investments (owner_id, lower(btrim(name)));

create table public.fin_investment_values (
  id            uuid primary key default gen_random_uuid(),
  owner_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  investment_id uuid not null,
  value_date    date not null,
  value_cents   bigint not null check (value_cents >= 0),
  created_at    timestamptz not null default now(),
  foreign key (owner_id, investment_id) references public.fin_investments (owner_id, id) on delete cascade,
  unique (investment_id, value_date)
);
comment on table public.fin_investment_values is 'Valor de mercado informado manualmente em uma data de referência.';

-- ---------------------------------------------------------------------------
-- Recorrências e ajustes por ocorrência
-- ---------------------------------------------------------------------------
create table public.fin_recurrences (
  id           uuid primary key default gen_random_uuid(),
  owner_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind         text not null check (kind in ('receita', 'despesa')),
  description  text not null check (char_length(btrim(description)) between 1 and 80),
  category     text check (category is null or char_length(category) <= 60),
  amount_cents bigint not null check (amount_cents > 0),
  day_of_month smallint not null default 1 check (day_of_month between 1 and 31),
  start_month  date not null check (start_month = date_trunc('month', start_month)),
  end_month    date check (end_month is null or (end_month = date_trunc('month', end_month) and end_month >= start_month)),
  account_id   uuid,
  card_id      uuid,
  is_estimate  boolean not null default false,
  archived     boolean not null default false,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (owner_id, id),
  check (account_id is null or card_id is null),
  check (card_id is null or kind = 'despesa'),
  foreign key (owner_id, account_id) references public.fin_accounts (owner_id, id),
  foreign key (owner_id, card_id) references public.fin_cards (owner_id, id)
);
comment on column public.fin_recurrences.is_estimate is 'Valor variável (ex.: conta de luz): aparece como estimado na projeção.';

create table public.fin_recurrence_overrides (
  id            uuid primary key default gen_random_uuid(),
  owner_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  recurrence_id uuid not null,
  month         date not null check (month = date_trunc('month', month)),
  amount_cents  bigint check (amount_cents is null or amount_cents > 0),
  skip          boolean not null default false,
  note          text check (note is null or char_length(note) <= 120),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  check (skip or amount_cents is not null),
  unique (recurrence_id, month),
  foreign key (owner_id, recurrence_id) references public.fin_recurrences (owner_id, id) on delete cascade
);
comment on table public.fin_recurrence_overrides is 'Ajuste de UMA ocorrência (valor diferente ou pular o mês) sem alterar as demais.';

-- ---------------------------------------------------------------------------
-- Compras no cartão e parcelas
-- ---------------------------------------------------------------------------
create table public.fin_card_purchases (
  id                 uuid primary key default gen_random_uuid(),
  owner_id           uuid not null default auth.uid() references auth.users (id) on delete cascade,
  card_id            uuid not null,
  description        text not null check (char_length(btrim(description)) between 1 and 120),
  category           text check (category is null or char_length(category) <= 60),
  purchase_date      date,
  installments_total smallint not null check (installments_total between 1 and 48),
  recurrence_id      uuid,
  recurrence_month   date,
  source             text not null default 'manual' check (source in ('manual', 'open_finance')),
  external_id        text check (external_id is null or char_length(external_id) <= 200),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (owner_id, id),
  unique (owner_id, id, card_id),
  check ((recurrence_id is null) = (recurrence_month is null)),
  foreign key (owner_id, card_id) references public.fin_cards (owner_id, id),
  foreign key (owner_id, recurrence_id) references public.fin_recurrences (owner_id, id)
);
comment on column public.fin_card_purchases.purchase_date is 'Pode ficar vazio ao cadastrar só as parcelas restantes de uma compra antiga.';
create unique index fin_card_purchases_external_idx on public.fin_card_purchases (owner_id, source, external_id) where external_id is not null;
create unique index fin_card_purchases_recurrence_idx on public.fin_card_purchases (recurrence_id, recurrence_month) where recurrence_id is not null;

create table public.fin_installments (
  id                 uuid primary key default gen_random_uuid(),
  owner_id           uuid not null default auth.uid() references auth.users (id) on delete cascade,
  purchase_id        uuid not null,
  card_id            uuid not null,
  number             smallint not null,
  installments_total smallint not null,
  amount_cents       bigint not null check (amount_cents > 0),
  invoice_month      date not null check (invoice_month = date_trunc('month', invoice_month)),
  created_at         timestamptz not null default now(),
  unique (purchase_id, number),
  check (number between 1 and installments_total),
  foreign key (owner_id, purchase_id, card_id) references public.fin_card_purchases (owner_id, id, card_id) on delete cascade
);
comment on column public.fin_installments.invoice_month is 'Mês de VENCIMENTO da fatura em que a parcela entra (dia 1 do mês).';
create index fin_installments_card_month_idx on public.fin_installments (card_id, invoice_month);
create index fin_installments_owner_month_idx on public.fin_installments (owner_id, invoice_month);

-- ---------------------------------------------------------------------------
-- Lançamentos (tudo que movimenta dinheiro de uma conta)
-- ---------------------------------------------------------------------------
create table public.fin_transactions (
  id               uuid primary key default gen_random_uuid(),
  owner_id         uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind             text not null check (kind in (
                     'receita', 'despesa', 'transferencia', 'pagamento_fatura',
                     'guardar', 'resgatar', 'aportar', 'resgatar_investimento')),
  account_id       uuid not null,
  to_account_id    uuid,
  card_id          uuid,
  invoice_month    date check (invoice_month is null or invoice_month = date_trunc('month', invoice_month)),
  piggy_bank_id    uuid,
  investment_id    uuid,
  amount_cents     bigint not null check (amount_cents > 0),
  occurred_on      date not null,
  status           text not null default 'efetivado' check (status in ('efetivado', 'pendente')),
  description      text check (description is null or char_length(description) <= 120),
  category         text check (category is null or char_length(category) <= 60),
  recurrence_id    uuid,
  recurrence_month date check (recurrence_month is null or recurrence_month = date_trunc('month', recurrence_month)),
  source           text not null default 'manual' check (source in ('manual', 'open_finance')),
  external_id      text check (external_id is null or char_length(external_id) <= 200),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint fin_transactions_shape check (
        ((kind = 'transferencia') = (to_account_id is not null))
    and ((kind = 'pagamento_fatura') = (card_id is not null))
    and ((card_id is null) = (invoice_month is null))
    and ((kind in ('guardar', 'resgatar')) = (piggy_bank_id is not null))
    and ((kind in ('aportar', 'resgatar_investimento')) = (investment_id is not null))
    and (to_account_id is null or to_account_id <> account_id)
    and ((recurrence_id is null) = (recurrence_month is null))
    and (recurrence_id is null or kind in ('receita', 'despesa'))
  ),
  foreign key (owner_id, account_id) references public.fin_accounts (owner_id, id),
  foreign key (owner_id, to_account_id) references public.fin_accounts (owner_id, id),
  foreign key (owner_id, card_id) references public.fin_cards (owner_id, id),
  foreign key (owner_id, piggy_bank_id) references public.fin_piggy_banks (owner_id, id),
  foreign key (owner_id, investment_id) references public.fin_investments (owner_id, id),
  foreign key (owner_id, recurrence_id) references public.fin_recurrences (owner_id, id)
);
comment on column public.fin_transactions.account_id is 'Conta movimentada (origem nas saídas e na transferência; destino em receita e resgates).';
create index fin_transactions_owner_date_idx on public.fin_transactions (owner_id, occurred_on);
create index fin_transactions_account_idx on public.fin_transactions (account_id);
create index fin_transactions_to_account_idx on public.fin_transactions (to_account_id) where to_account_id is not null;
create index fin_transactions_invoice_idx on public.fin_transactions (card_id, invoice_month) where card_id is not null;
create index fin_transactions_piggy_idx on public.fin_transactions (piggy_bank_id) where piggy_bank_id is not null;
create index fin_transactions_investment_idx on public.fin_transactions (investment_id) where investment_id is not null;
create unique index fin_transactions_recurrence_idx on public.fin_transactions (recurrence_id, recurrence_month) where recurrence_id is not null;
create unique index fin_transactions_external_idx on public.fin_transactions (owner_id, source, external_id) where external_id is not null;

-- Regras que dependem de outras linhas
create or replace function public.fin_transactions_before_write()
returns trigger language plpgsql set search_path = ''
as $$
declare
  v_piggy_account uuid;
  v_piggy_initial bigint;
  v_piggy_ref     date;
  v_balance       bigint;
  v_open          bigint;
  v_rec_kind      text;
begin
  if tg_op = 'UPDATE' and new.owner_id is distinct from old.owner_id then
    raise exception 'dono_imutavel' using errcode = '42501';
  end if;

  if new.kind in ('guardar', 'resgatar') then
    select p.account_id, p.initial_balance_cents, p.reference_date
      into v_piggy_account, v_piggy_initial, v_piggy_ref
      from public.fin_piggy_banks p where p.id = new.piggy_bank_id;
    if v_piggy_account is not null and v_piggy_account <> new.account_id then
      raise exception 'cofrinho_de_outra_conta' using errcode = '23514',
        hint = 'Este cofrinho é uma reserva de outra conta.';
    end if;
    if new.kind = 'resgatar' and new.status = 'efetivado' then
      select v_piggy_initial + coalesce(sum(case when t.kind = 'guardar' then t.amount_cents else -t.amount_cents end), 0)
        into v_balance
        from public.fin_transactions t
       where t.piggy_bank_id = new.piggy_bank_id and t.id <> new.id
         and t.status = 'efetivado' and t.occurred_on > v_piggy_ref;
      if new.amount_cents > v_balance then
        raise exception 'resgate_maior_que_saldo' using errcode = '23514',
          hint = 'O resgate é maior que o saldo do cofrinho.';
      end if;
    end if;
  elsif new.kind = 'pagamento_fatura' then
    select coalesce(sum(i.amount_cents), 0)
         - coalesce((select sum(t.amount_cents) from public.fin_transactions t
                      where t.kind = 'pagamento_fatura' and t.card_id = new.card_id
                        and t.invoice_month = new.invoice_month and t.id <> new.id), 0)
      into v_open
      from public.fin_installments i
     where i.card_id = new.card_id and i.invoice_month = new.invoice_month;
    if new.amount_cents > v_open then
      raise exception 'pagamento_maior_que_fatura' using errcode = '23514',
        hint = 'O pagamento é maior que o valor em aberto da fatura.';
    end if;
  end if;

  if new.recurrence_id is not null then
    select r.kind into v_rec_kind from public.fin_recurrences r where r.id = new.recurrence_id;
    if v_rec_kind is distinct from new.kind then
      raise exception 'recorrencia_tipo' using errcode = '23514';
    end if;
  end if;

  return new;
end;
$$;

create trigger fin_transactions_before_write
  before insert or update on public.fin_transactions
  for each row execute function public.fin_transactions_before_write();

-- updated_at + dono imutável nas demais tabelas
do $$
declare t text;
begin
  foreach t in array array['fin_accounts', 'fin_cards', 'fin_piggy_banks', 'fin_investments',
                           'fin_recurrences', 'fin_recurrence_overrides', 'fin_card_purchases', 'fin_transactions']
  loop
    execute format('create trigger %I before update on public.%I for each row execute function public.set_updated_at()',
                   t || '_set_updated_at', t);
  end loop;
  foreach t in array array['fin_accounts', 'fin_cards', 'fin_piggy_banks', 'fin_investments', 'fin_investment_values',
                           'fin_recurrences', 'fin_recurrence_overrides', 'fin_card_purchases', 'fin_installments']
  loop
    execute format('create trigger %I before update on public.%I for each row execute function public.fin_keep_owner()',
                   t || '_keep_owner', t);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Acesso: só o dono
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['fin_accounts', 'fin_cards', 'fin_piggy_banks', 'fin_investments', 'fin_investment_values',
                           'fin_recurrences', 'fin_recurrence_overrides', 'fin_card_purchases', 'fin_installments',
                           'fin_transactions']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for all to authenticated
                      using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id)',
                   t || ': só o dono', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Cartão: mês da fatura e registro de compras (atômico)
-- ---------------------------------------------------------------------------
-- Compra antes do dia de fechamento entra na fatura que fecha neste mês; no dia
-- do fechamento ou depois, na seguinte. O mês da fatura é o mês do VENCIMENTO.
create or replace function public.fin_invoice_month_for(p_card_id uuid, p_date date)
returns date language plpgsql stable set search_path = ''
as $$
declare
  v_closing_day smallint;
  v_due_day     smallint;
  v_closing_month date;
begin
  select c.closing_day, c.due_day into v_closing_day, v_due_day from public.fin_cards c where c.id = p_card_id;
  if not found then
    raise exception 'cartao_nao_encontrado' using errcode = 'P0002';
  end if;
  if p_date >= public.fin_day_in_month(p_date, v_closing_day) then
    v_closing_month := (public.fin_month(p_date) + interval '1 month')::date;
  else
    v_closing_month := public.fin_month(p_date);
  end if;
  if v_due_day > v_closing_day then
    return v_closing_month;
  end if;
  return (v_closing_month + interval '1 month')::date;
end;
$$;

-- Compra nova (p_total_cents, a partir da parcela 1) ou só as parcelas restantes
-- de uma compra em andamento (p_installment_cents + p_first_number + p_first_invoice_month).
create or replace function public.fin_register_card_purchase(
  p_card_id             uuid,
  p_description         text,
  p_installments_total  int,
  p_total_cents         bigint default null,
  p_installment_cents   bigint default null,
  p_purchase_date       date default null,
  p_first_number        int default 1,
  p_first_invoice_month date default null,
  p_category            text default null,
  p_recurrence_id       uuid default null,
  p_recurrence_month    date default null
)
returns uuid language plpgsql security invoker set search_path = ''
as $$
declare
  v_id          uuid;
  v_first_month date;
  v_base        bigint := 0;
  v_rest        bigint := 0;
  k             int;
begin
  if p_installments_total is null or p_installments_total not between 1 and 48 then
    raise exception 'parcelas_invalidas' using errcode = '22023', hint = 'Use de 1 a 48 parcelas.';
  end if;
  if p_first_number is null or p_first_number not between 1 and p_installments_total then
    raise exception 'parcela_inicial_invalida' using errcode = '22023',
      hint = 'A próxima parcela precisa estar entre 1 e o total de parcelas.';
  end if;
  if (p_total_cents is null) = (p_installment_cents is null) then
    raise exception 'informe_total_ou_parcela' using errcode = '22023',
      hint = 'Informe o valor total (compra nova) ou o valor da parcela (parcelas restantes).';
  end if;
  if p_total_cents is not null and (p_first_number <> 1 or p_total_cents < p_installments_total) then
    raise exception 'valor_total_invalido' using errcode = '22023';
  end if;
  if p_installment_cents is not null and p_installment_cents <= 0 then
    raise exception 'valor_parcela_invalido' using errcode = '22023';
  end if;

  if p_first_invoice_month is not null then
    v_first_month := public.fin_month(p_first_invoice_month);
  elsif p_purchase_date is not null and p_first_number = 1 then
    v_first_month := public.fin_invoice_month_for(p_card_id, p_purchase_date);
  else
    raise exception 'informe_mes_da_fatura' using errcode = '22023',
      hint = 'Informe o mês da fatura da próxima parcela.';
  end if;

  if p_recurrence_id is not null and not exists (
    select 1 from public.fin_recurrences r where r.id = p_recurrence_id and r.card_id = p_card_id
  ) then
    raise exception 'recorrencia_de_outro_cartao' using errcode = '23514';
  end if;

  insert into public.fin_card_purchases
    (card_id, description, category, purchase_date, installments_total, recurrence_id, recurrence_month)
  values
    (p_card_id, btrim(p_description), p_category, p_purchase_date, p_installments_total,
     p_recurrence_id, public.fin_month(p_recurrence_month))
  returning id into v_id;

  if p_total_cents is not null then
    v_base := p_total_cents / p_installments_total;
    v_rest := p_total_cents - v_base * p_installments_total;
  end if;

  for k in p_first_number .. p_installments_total loop
    insert into public.fin_installments (purchase_id, card_id, number, installments_total, amount_cents, invoice_month)
    values (
      v_id, p_card_id, k, p_installments_total,
      coalesce(p_installment_cents, v_base + case when k = 1 then v_rest else 0 end),
      (v_first_month + make_interval(months => k - p_first_number))::date
    );
  end loop;

  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Cálculos (security invoker: cada conta só enxerga os próprios dados)
-- p_today é a data local do aparelho, para não depender do fuso do servidor.
-- ---------------------------------------------------------------------------
create or replace function public.fin_piggy_balances(p_today date)
returns table (
  piggy_bank_id uuid, name text, account_id uuid, goal_cents bigint, goal_date date,
  monthly_plan_cents bigint, archived boolean, balance_cents bigint
)
language sql stable set search_path = ''
as $$
  select p.id, p.name, p.account_id, p.goal_cents, p.goal_date, p.monthly_plan_cents, p.archived,
         (p.initial_balance_cents + coalesce(sum(
            case when t.kind = 'guardar' then t.amount_cents else -t.amount_cents end
          ) filter (where t.status = 'efetivado' and t.occurred_on > p.reference_date and t.occurred_on <= p_today), 0))::bigint
    from public.fin_piggy_banks p
    left join public.fin_transactions t on t.piggy_bank_id = p.id
   group by p.id
$$;

create or replace function public.fin_account_balances(p_today date)
returns table (
  account_id uuid, name text, bank text, archived boolean, reference_date date,
  saldo_bruto_cents bigint, reservado_cents bigint, disponivel_cents bigint
)
language sql stable set search_path = ''
as $$
  with mov as (
    select t.account_id as acc,
           case when t.kind in ('receita', 'resgatar', 'resgatar_investimento')
                then t.amount_cents else -t.amount_cents end as delta,
           t.occurred_on, t.status
      from public.fin_transactions t
      left join public.fin_piggy_banks p on p.id = t.piggy_bank_id
     -- guardar/resgatar em reserva da própria conta não muda o saldo bruto
     where not (t.kind in ('guardar', 'resgatar') and p.account_id is not distinct from t.account_id)
    union all
    select t.to_account_id, t.amount_cents, t.occurred_on, t.status
      from public.fin_transactions t
     where t.kind = 'transferencia'
  ),
  bruto as (
    select a.id,
           coalesce(sum(m.delta) filter (
             where m.status = 'efetivado' and m.occurred_on > a.reference_date and m.occurred_on <= p_today), 0) as delta
      from public.fin_accounts a
      left join mov m on m.acc = a.id
     group by a.id
  ),
  reserva as (
    select pb.account_id, sum(pb.balance_cents) as total
      from public.fin_piggy_balances(p_today) pb
     where pb.account_id is not null and not pb.archived
     group by pb.account_id
  )
  select a.id, a.name, a.bank, a.archived, a.reference_date,
         (a.initial_balance_cents + b.delta)::bigint,
         coalesce(r.total, 0)::bigint,
         (a.initial_balance_cents + b.delta - coalesce(r.total, 0))::bigint
    from public.fin_accounts a
    join bruto b on b.id = a.id
    left join reserva r on r.account_id = a.id
$$;

create or replace function public.fin_investment_positions(p_today date)
returns table (
  investment_id uuid, name text, institution text, archived boolean,
  last_value_date date, last_value_cents bigint, current_value_cents bigint, net_contributed_cents bigint
)
language sql stable set search_path = ''
as $$
  with last_value as (
    select distinct on (v.investment_id) v.investment_id, v.value_date, v.value_cents
      from public.fin_investment_values v
     where v.value_date <= p_today
     order by v.investment_id, v.value_date desc
  )
  select i.id, i.name, i.institution, i.archived, l.value_date, l.value_cents,
         -- último valor informado + aportes/resgates posteriores a ele
         (coalesce(l.value_cents, 0) + coalesce(sum(
            case when t.kind = 'aportar' then t.amount_cents else -t.amount_cents end
          ) filter (where t.status = 'efetivado' and t.occurred_on <= p_today
                      and (l.value_date is null or t.occurred_on > l.value_date)), 0))::bigint,
         coalesce(sum(case when t.kind = 'aportar' then t.amount_cents else -t.amount_cents end)
           filter (where t.status = 'efetivado' and t.occurred_on <= p_today), 0)::bigint
    from public.fin_investments i
    left join last_value l on l.investment_id = i.id
    left join public.fin_transactions t on t.investment_id = i.id
   group by i.id, l.value_date, l.value_cents
$$;

create or replace function public.fin_invoices(p_from date, p_to date)
returns table (
  card_id uuid, card_name text, bank text, invoice_month date, closing_date date, due_date date,
  total_cents bigint, paid_cents bigint, open_cents bigint, installments_count bigint
)
language sql stable set search_path = ''
as $$
  with inst as (
    select i.card_id, i.invoice_month, sum(i.amount_cents) as total, count(*) as n
      from public.fin_installments i
     where i.invoice_month between public.fin_month(p_from) and public.fin_month(p_to)
     group by i.card_id, i.invoice_month
  ),
  pay as (
    select t.card_id, t.invoice_month, sum(t.amount_cents) as paid
      from public.fin_transactions t
     where t.kind = 'pagamento_fatura' and t.status = 'efetivado'
       and t.invoice_month between public.fin_month(p_from) and public.fin_month(p_to)
     group by t.card_id, t.invoice_month
  ),
  keys as (
    select inst.card_id, inst.invoice_month from inst
    union
    select pay.card_id, pay.invoice_month from pay
  )
  select c.id, c.name, c.bank, k.invoice_month,
         case when c.due_day > c.closing_day
              then public.fin_day_in_month(k.invoice_month, c.closing_day)
              else public.fin_day_in_month((k.invoice_month - interval '1 month')::date, c.closing_day) end,
         public.fin_day_in_month(k.invoice_month, c.due_day),
         coalesce(inst.total, 0)::bigint,
         coalesce(pay.paid, 0)::bigint,
         greatest(coalesce(inst.total, 0) - coalesce(pay.paid, 0), 0)::bigint,
         coalesce(inst.n, 0)::bigint
    from keys k
    join public.fin_cards c on c.id = k.card_id
    left join inst on inst.card_id = k.card_id and inst.invoice_month = k.invoice_month
    left join pay on pay.card_id = k.card_id and pay.invoice_month = k.invoice_month
   order by k.invoice_month, c.name
$$;

-- Despesas do mês por banco: despesas efetivadas das contas + parcelas das
-- faturas que vencem no mês. Transferências, pagamentos de fatura, cofrinhos e
-- investimentos NÃO entram.
create or replace function public.fin_expenses_by_bank(p_month date)
returns table (bank text, expense_count bigint, total_cents bigint)
language sql stable set search_path = ''
as $$
  with items as (
    select a.bank, t.amount_cents
      from public.fin_transactions t
      join public.fin_accounts a on a.id = t.account_id
     where t.kind = 'despesa' and t.status = 'efetivado'
       and t.occurred_on >= public.fin_month(p_month)
       and t.occurred_on < (public.fin_month(p_month) + interval '1 month')::date
    union all
    select c.bank, i.amount_cents
      from public.fin_installments i
      join public.fin_cards c on c.id = i.card_id
     where i.invoice_month = public.fin_month(p_month)
  )
  select items.bank, count(*)::bigint, sum(items.amount_cents)::bigint
    from items
   group by items.bank
   order by sum(items.amount_cents) desc, items.bank
$$;

-- Itens da projeção mês a mês.
-- status: confirmado (já aconteceu), pendente (valor conhecido, ainda não
-- aconteceu) ou estimado (recorrência de valor variável, sem ajuste).
create or replace function public.fin_projection_items(p_from date, p_months int)
returns table (
  month date, kind text, source text, source_id uuid, description text,
  amount_cents bigint, status text, is_last boolean, detail text
)
language sql stable set search_path = ''
as $$
  with months as (
    select (public.fin_month(p_from) + make_interval(months => g))::date as m
      from generate_series(0, greatest(least(coalesce(p_months, 12), 36), 1) - 1) as g
  ),
  rec as (
    select ms.m, r.id, r.kind, r.description, r.amount_cents, r.is_estimate, r.end_month, r.card_id,
           o.amount_cents as ov_amount, coalesce(o.skip, false) as ov_skip,
           tx.amount_cents as tx_amount, tx.status as tx_status,
           cp.id as cp_id
      from months ms
      join public.fin_recurrences r
        on not r.archived and r.start_month <= ms.m and (r.end_month is null or ms.m <= r.end_month)
      left join public.fin_recurrence_overrides o on o.recurrence_id = r.id and o.month = ms.m
      left join public.fin_transactions tx on tx.recurrence_id = r.id and tx.recurrence_month = ms.m
      left join public.fin_card_purchases cp on cp.recurrence_id = r.id and cp.recurrence_month = ms.m
  ),
  invoice_paid as (
    select i.card_id, i.invoice_month,
           sum(i.amount_cents) <= coalesce((
             select sum(t.amount_cents) from public.fin_transactions t
              where t.kind = 'pagamento_fatura' and t.status = 'efetivado'
                and t.card_id = i.card_id and t.invoice_month = i.invoice_month), 0) as paid
      from public.fin_installments i
     where i.invoice_month in (select m from months)
     group by i.card_id, i.invoice_month
  )
  -- recorrências (as de cartão já registradas viram parcela e saem daqui)
  select rec.m, rec.kind, 'recorrencia', rec.id, rec.description,
         coalesce(rec.tx_amount, rec.ov_amount, rec.amount_cents)::bigint,
         case when rec.tx_status = 'efetivado' then 'confirmado'
              when rec.tx_status = 'pendente' then 'pendente'
              when rec.ov_amount is not null then 'pendente'
              when rec.is_estimate then 'estimado'
              else 'pendente' end,
         coalesce(rec.end_month = rec.m, false),
         case when rec.end_month is not null then 'termina em ' || to_char(rec.end_month, 'MM/YYYY')
              else 'mensal' end
           || case when rec.ov_amount is not null and rec.tx_amount is null then ' · ajustado' else '' end
           || case when rec.card_id is not null then ' · cartão' else '' end
    from rec
   where not rec.ov_skip and rec.cp_id is null
  union all
  -- parcelas de cartão, no mês de vencimento da fatura
  select i.invoice_month, 'despesa', 'parcela', p.id, p.description, i.amount_cents,
         case when ip.paid then 'confirmado' else 'pendente' end,
         i.number = i.installments_total,
         'parcela ' || i.number || '/' || i.installments_total || ' · ' || c.name
    from public.fin_installments i
    join public.fin_card_purchases p on p.id = i.purchase_id
    join public.fin_cards c on c.id = i.card_id
    join invoice_paid ip on ip.card_id = i.card_id and ip.invoice_month = i.invoice_month
  union all
  -- receitas e despesas avulsas
  select public.fin_month(t.occurred_on), t.kind, 'lancamento', t.id,
         coalesce(t.description, t.kind), t.amount_cents,
         case when t.status = 'efetivado' then 'confirmado' else 'pendente' end,
         false, null
    from public.fin_transactions t
   where t.kind in ('receita', 'despesa') and t.recurrence_id is null
     and public.fin_month(t.occurred_on) in (select m from months)
  union all
  -- aportes planejados nos cofrinhos
  select ms.m, 'aporte', 'cofrinho', pb.id, pb.name, pb.monthly_plan_cents,
         case when coalesce((
                select sum(t.amount_cents) from public.fin_transactions t
                 where t.piggy_bank_id = pb.id and t.kind = 'guardar' and t.status = 'efetivado'
                   and public.fin_month(t.occurred_on) = ms.m), 0) >= pb.monthly_plan_cents
              then 'confirmado' else 'pendente' end,
         coalesce(public.fin_month(pb.goal_date) = ms.m, false),
         case when pb.goal_date is not null then 'meta até ' || to_char(pb.goal_date, 'MM/YYYY') else null end
    from months ms
    join public.fin_piggy_banks pb
      on pb.monthly_plan_cents > 0 and not pb.archived
     and (pb.goal_date is null or ms.m <= public.fin_month(pb.goal_date))
$$;

create or replace function public.fin_projection_summary(p_from date, p_months int)
returns table (
  month date, income_cents bigint, commitments_cents bigint, surplus_before_cents bigint,
  planned_saving_cents bigint, surplus_after_cents bigint,
  estimated_cents bigint, pending_cents bigint, ending text
)
language sql stable set search_path = ''
as $$
  with months as (
    select (public.fin_month(p_from) + make_interval(months => g))::date as m
      from generate_series(0, greatest(least(coalesce(p_months, 12), 36), 1) - 1) as g
  ),
  items as (select * from public.fin_projection_items(p_from, p_months))
  select ms.m,
         coalesce(sum(it.amount_cents) filter (where it.kind = 'receita'), 0)::bigint,
         coalesce(sum(it.amount_cents) filter (where it.kind = 'despesa'), 0)::bigint,
         (coalesce(sum(it.amount_cents) filter (where it.kind = 'receita'), 0)
          - coalesce(sum(it.amount_cents) filter (where it.kind = 'despesa'), 0))::bigint,
         coalesce(sum(it.amount_cents) filter (where it.kind = 'aporte'), 0)::bigint,
         (coalesce(sum(it.amount_cents) filter (where it.kind = 'receita'), 0)
          - coalesce(sum(it.amount_cents) filter (where it.kind = 'despesa'), 0)
          - coalesce(sum(it.amount_cents) filter (where it.kind = 'aporte'), 0))::bigint,
         coalesce(sum(it.amount_cents) filter (where it.status = 'estimado'), 0)::bigint,
         coalesce(sum(it.amount_cents) filter (where it.status = 'pendente' and it.kind <> 'aporte'), 0)::bigint,
         string_agg(it.description, ', ' order by it.description) filter (where it.is_last and it.source in ('parcela', 'recorrencia'))
    from months ms
    left join items it on it.month = ms.m
   group by ms.m
   order by ms.m
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'fin_invoice_month_for(uuid, date)',
    'fin_register_card_purchase(uuid, text, int, bigint, bigint, date, int, date, text, uuid, date)',
    'fin_piggy_balances(date)', 'fin_account_balances(date)', 'fin_investment_positions(date)',
    'fin_invoices(date, date)', 'fin_expenses_by_bank(date)',
    'fin_projection_items(date, int)', 'fin_projection_summary(date, int)']
  loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end;
$$;
