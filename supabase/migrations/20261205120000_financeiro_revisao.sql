-- ~/2027 · Etapa 3 · Revisão do Financeiro
--
-- 1. Lançamento com data futura = AGENDADO: fica fora do saldo de hoje e das
--    despesas realizadas do mês; aparece na projeção do mês dele.
-- 2. Fatura escolhida no cadastro da compra é a usada em todos os cálculos
--    (a função de sugestão continua sendo fin_invoice_month_for).
-- 3. Assinatura no cartão: projetada no mês de VENCIMENTO da fatura em que a
--    cobrança cai; ao registrar, vira compra com a data real da cobrança e
--    substitui a ocorrência projetada (nunca conta as duas).
-- 4. Edição: receitas e despesas manuais podem mudar descrição, valor e data.
--    Transferências, pagamentos de fatura, cofrinhos, investimentos e parcelas
--    têm edição restrita (só situação e descrição nos lançamentos internos).
-- 5. Projeção com previsto, pago e em aberto; fatura vira uma linha própria
--    (ex.: previsto R$ 300, pago R$ 100, a pagar R$ 200) com as parcelas e
--    assinaturas dentro dela.

-- ---------------------------------------------------------------------------
-- Edição restrita
-- ---------------------------------------------------------------------------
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
  if tg_op = 'UPDATE' then
    if new.owner_id is distinct from old.owner_id then
      raise exception 'dono_imutavel' using errcode = '42501';
    end if;
    -- O tipo e as ligações nunca mudam numa edição.
    if new.kind is distinct from old.kind
       or new.account_id is distinct from old.account_id
       or new.to_account_id is distinct from old.to_account_id
       or new.card_id is distinct from old.card_id
       or new.invoice_month is distinct from old.invoice_month
       or new.piggy_bank_id is distinct from old.piggy_bank_id
       or new.investment_id is distinct from old.investment_id
       or new.recurrence_id is distinct from old.recurrence_id
       or new.recurrence_month is distinct from old.recurrence_month
       or new.source is distinct from old.source
       or new.external_id is distinct from old.external_id then
      raise exception 'edicao_restrita' using errcode = '42501',
        hint = 'Exclua e lance de novo para mudar o tipo, a conta ou a ligação.';
    end if;
    -- Valor e data: só em receitas e despesas manuais.
    if (new.amount_cents is distinct from old.amount_cents or new.occurred_on is distinct from old.occurred_on)
       and (old.kind not in ('receita', 'despesa') or old.source <> 'manual') then
      raise exception 'edicao_restrita' using errcode = '42501',
        hint = 'Transferências, pagamentos de fatura e movimentações internas não têm valor ou data editáveis.';
    end if;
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

-- Parcelas não são editadas: para corrigir, exclua a compra e registre de novo.
create or replace function public.fin_installments_no_update()
returns trigger language plpgsql set search_path = ''
as $$
begin
  raise exception 'edicao_restrita' using errcode = '42501',
    hint = 'Parcelas não são editáveis. Exclua a compra e registre de novo.';
end;
$$;

create trigger fin_installments_no_update
  before update on public.fin_installments
  for each row execute function public.fin_installments_no_update();

-- ---------------------------------------------------------------------------
-- Despesas do mês por banco: realizadas (até hoje) + parcelas da fatura do mês.
-- Despesas agendadas (data futura) vêm separadas.
-- ---------------------------------------------------------------------------
drop function if exists public.fin_expenses_by_bank(date);

create or replace function public.fin_expenses_by_bank(p_month date, p_today date)
returns table (bank text, expense_count bigint, total_cents bigint, scheduled_count bigint, scheduled_cents bigint)
language sql stable set search_path = ''
as $$
  with items as (
    select a.bank, t.amount_cents, t.occurred_on > p_today as scheduled
      from public.fin_transactions t
      join public.fin_accounts a on a.id = t.account_id
     where t.kind = 'despesa' and t.status = 'efetivado'
       and t.occurred_on >= public.fin_month(p_month)
       and t.occurred_on < (public.fin_month(p_month) + interval '1 month')::date
    union all
    select c.bank, i.amount_cents, false
      from public.fin_installments i
      join public.fin_cards c on c.id = i.card_id
     where i.invoice_month = public.fin_month(p_month)
  )
  select items.bank,
         count(*) filter (where not items.scheduled)::bigint,
         coalesce(sum(items.amount_cents) filter (where not items.scheduled), 0)::bigint,
         count(*) filter (where items.scheduled)::bigint,
         coalesce(sum(items.amount_cents) filter (where items.scheduled), 0)::bigint
    from items
   group by items.bank
   order by 3 desc, items.bank
$$;

-- ---------------------------------------------------------------------------
-- Projeção
-- status: confirmado (já aconteceu), agendado (data futura), parcial (fatura
-- paga em parte), pendente (valor conhecido) ou estimado (valor variável).
-- counts = entra nos totais. Parcelas e assinaturas ficam DENTRO da linha da
-- fatura (counts = false, invoice_key = cartão:mês) para não contar duas vezes.
-- occurrence_month = mês da cobrança da recorrência (para ajustar/registrar).
-- ---------------------------------------------------------------------------
drop function if exists public.fin_projection_summary(date, int);
drop function if exists public.fin_projection_items(date, int);

create or replace function public.fin_projection_items(p_from date, p_months int, p_today date)
returns table (
  month date, kind text, source text, source_id uuid, description text,
  amount_cents bigint, paid_cents bigint, open_cents bigint, status text,
  is_last boolean, detail text, invoice_key text, counts boolean, occurrence_month date
)
language sql stable set search_path = ''
as $$
  with params as (
    select public.fin_month(p_from) as m0,
           (public.fin_month(p_from) + make_interval(months => greatest(least(coalesce(p_months, 12), 36), 1) - 1))::date as m1
  ),
  months as (
    select g::date as m from params, generate_series(params.m0, params.m1, interval '1 month') as g
  ),
  -- cobranças podem cair em fatura de mês seguinte: começa 2 meses antes
  charge_months as (
    select g::date as m from params, generate_series((params.m0 - interval '2 months')::date, params.m1, interval '1 month') as g
  ),
  occ as (
    select cm.m as charge_month, r.id, r.kind, r.description, r.amount_cents, r.is_estimate, r.end_month, r.card_id,
           public.fin_day_in_month(cm.m, r.day_of_month) as charge_date,
           o.amount_cents as ov_amount,
           tx.amount_cents as tx_amount, tx.status as tx_status, tx.occurred_on as tx_date
      from charge_months cm
      join public.fin_recurrences r
        on not r.archived and r.start_month <= cm.m and (r.end_month is null or cm.m <= r.end_month)
      left join public.fin_recurrence_overrides o on o.recurrence_id = r.id and o.month = cm.m
      left join public.fin_transactions tx on tx.recurrence_id = r.id and tx.recurrence_month = cm.m
     where not coalesce(o.skip, false)
       -- assinatura de cartão já registrada vira parcela: sai daqui
       and not exists (select 1 from public.fin_card_purchases cp where cp.recurrence_id = r.id and cp.recurrence_month = cm.m)
  ),
  occ2 as (
    select occ.*,
           case when occ.card_id is null then occ.charge_month
                else public.fin_invoice_month_for(occ.card_id, occ.charge_date) end as proj_month
      from occ
  ),
  card_children as (
    select i.invoice_month as month, p.id as source_id, p.description, i.amount_cents as amount,
           'parcela'::text as source, false as estimated,
           i.number = i.installments_total as is_last,
           'parcela ' || i.number || '/' || i.installments_total
             || case when p.purchase_date is not null then ' · compra em ' || to_char(p.purchase_date, 'DD/MM/YYYY') else '' end as detail,
           i.card_id, null::date as occurrence_month
      from public.fin_installments i
      join public.fin_card_purchases p on p.id = i.purchase_id
     where i.invoice_month in (select m from months)
    union all
    select o.proj_month, o.id, o.description, coalesce(o.ov_amount, o.amount_cents),
           'recorrencia', o.is_estimate and o.ov_amount is null,
           coalesce(o.end_month = o.charge_month, false),
           'assinatura · cobrança em ' || to_char(o.charge_date, 'DD/MM/YYYY')
             || case when o.ov_amount is not null then ' · ajustado' else '' end,
           o.card_id, o.charge_month
      from occ2 o
     where o.card_id is not null and o.proj_month in (select m from months)
  ),
  invoices as (
    select cc.month, cc.card_id, sum(cc.amount) as amount, bool_or(cc.estimated) as has_estimate,
           coalesce((select sum(t.amount_cents) from public.fin_transactions t
                      where t.kind = 'pagamento_fatura' and t.status = 'efetivado' and t.occurred_on <= p_today
                        and t.card_id = cc.card_id and t.invoice_month = cc.month), 0) as paid
      from card_children cc
     group by cc.month, cc.card_id
  )
  -- fatura (entra nos totais)
  select inv.month, 'despesa', 'fatura', inv.card_id, 'Fatura ' || c.name,
         inv.amount::bigint, least(inv.paid, inv.amount)::bigint, greatest(inv.amount - inv.paid, 0)::bigint,
         case when inv.paid >= inv.amount then 'confirmado'
              when inv.paid > 0 then 'parcial'
              when inv.has_estimate then 'estimado'
              else 'pendente' end,
         false,
         'vence em ' || to_char(public.fin_day_in_month(inv.month, c.due_day), 'DD/MM/YYYY'),
         inv.card_id::text || ':' || inv.month::text, true, null::date
    from invoices inv
    join public.fin_cards c on c.id = inv.card_id
  union all
  -- parcelas e assinaturas dentro da fatura (não entram de novo nos totais)
  select cc.month, 'despesa', cc.source, cc.source_id, cc.description, cc.amount::bigint, null::bigint, null::bigint,
         case when inv.paid >= inv.amount then 'confirmado' when cc.estimated then 'estimado' else 'pendente' end,
         cc.is_last, cc.detail, cc.card_id::text || ':' || cc.month::text, false, cc.occurrence_month
    from card_children cc
    join invoices inv on inv.card_id = cc.card_id and inv.month = cc.month
  union all
  -- recorrências em conta
  select o.charge_month, o.kind, 'recorrencia', o.id, o.description,
         coalesce(o.tx_amount, o.ov_amount, o.amount_cents)::bigint,
         case when o.tx_status = 'efetivado' and o.tx_date <= p_today then o.tx_amount else 0 end::bigint,
         case when o.tx_status = 'efetivado' and o.tx_date <= p_today then 0
              else coalesce(o.tx_amount, o.ov_amount, o.amount_cents) end::bigint,
         case when o.tx_amount is not null and o.tx_date > p_today then 'agendado'
              when o.tx_status = 'efetivado' then 'confirmado'
              when o.tx_status = 'pendente' then 'pendente'
              when o.ov_amount is not null then 'pendente'
              when o.is_estimate then 'estimado'
              else 'pendente' end,
         coalesce(o.end_month = o.charge_month, false),
         case when o.end_month is not null then 'termina em ' || to_char(o.end_month, 'MM/YYYY') else 'mensal' end
           || case when o.tx_amount is not null and o.tx_date > p_today then ' · agendado para ' || to_char(o.tx_date, 'DD/MM/YYYY') else '' end
           || case when o.ov_amount is not null and o.tx_amount is null then ' · ajustado' else '' end,
         null, true, o.charge_month
    from occ2 o
   where o.card_id is null and o.charge_month in (select m from months)
  union all
  -- receitas e despesas avulsas (agendadas = data futura)
  select public.fin_month(t.occurred_on), t.kind, 'lancamento', t.id,
         coalesce(t.description, t.kind), t.amount_cents,
         case when t.status = 'efetivado' and t.occurred_on <= p_today then t.amount_cents else 0 end,
         case when t.status = 'efetivado' and t.occurred_on <= p_today then 0 else t.amount_cents end,
         case when t.occurred_on > p_today then 'agendado'
              when t.status = 'efetivado' then 'confirmado' else 'pendente' end,
         false,
         case when t.occurred_on > p_today then 'agendado para ' else 'em ' end || to_char(t.occurred_on, 'DD/MM/YYYY'),
         null, true, null
    from public.fin_transactions t
   where t.kind in ('receita', 'despesa') and t.recurrence_id is null
     and public.fin_month(t.occurred_on) in (select m from months)
  union all
  -- aportes planejados nos cofrinhos
  select ag.m, 'aporte', 'cofrinho', ag.id, ag.name, ag.plan,
         least(ag.saved, ag.plan), greatest(ag.plan - ag.saved, 0),
         case when ag.saved >= ag.plan then 'confirmado' when ag.saved > 0 then 'parcial' else 'pendente' end,
         ag.is_last, ag.detail, null, true, null
    from (
      select ms.m, pb.id, pb.name, pb.monthly_plan_cents as plan,
             coalesce((select sum(t.amount_cents) from public.fin_transactions t
                        where t.piggy_bank_id = pb.id and t.kind = 'guardar' and t.status = 'efetivado'
                          and t.occurred_on <= p_today and public.fin_month(t.occurred_on) = ms.m), 0) as saved,
             coalesce(public.fin_month(pb.goal_date) = ms.m, false) as is_last,
             case when pb.goal_date is not null then 'meta até ' || to_char(pb.goal_date, 'MM/YYYY') else null end as detail
        from months ms
        join public.fin_piggy_banks pb
          on pb.monthly_plan_cents > 0 and not pb.archived
         and (pb.goal_date is null or ms.m <= public.fin_month(pb.goal_date))
    ) ag
$$;

create or replace function public.fin_projection_summary(p_from date, p_months int, p_today date)
returns table (
  month date, income_cents bigint, commitments_cents bigint, paid_cents bigint, open_cents bigint,
  surplus_before_cents bigint, planned_saving_cents bigint, surplus_after_cents bigint,
  estimated_cents bigint, scheduled_cents bigint, ending text
)
language sql stable set search_path = ''
as $$
  with months as (
    select g::date as m
      from generate_series(public.fin_month(p_from),
                           (public.fin_month(p_from) + make_interval(months => greatest(least(coalesce(p_months, 12), 36), 1) - 1))::date,
                           interval '1 month') as g
  ),
  items as (select * from public.fin_projection_items(p_from, p_months, p_today))
  select ms.m,
         coalesce(sum(it.amount_cents) filter (where it.counts and it.kind = 'receita'), 0)::bigint,
         coalesce(sum(it.amount_cents) filter (where it.counts and it.kind = 'despesa'), 0)::bigint,
         coalesce(sum(it.paid_cents) filter (where it.counts and it.kind = 'despesa'), 0)::bigint,
         coalesce(sum(it.open_cents) filter (where it.counts and it.kind = 'despesa'), 0)::bigint,
         (coalesce(sum(it.amount_cents) filter (where it.counts and it.kind = 'receita'), 0)
          - coalesce(sum(it.amount_cents) filter (where it.counts and it.kind = 'despesa'), 0))::bigint,
         coalesce(sum(it.amount_cents) filter (where it.counts and it.kind = 'aporte'), 0)::bigint,
         (coalesce(sum(it.amount_cents) filter (where it.counts and it.kind = 'receita'), 0)
          - coalesce(sum(it.amount_cents) filter (where it.counts and it.kind = 'despesa'), 0)
          - coalesce(sum(it.amount_cents) filter (where it.counts and it.kind = 'aporte'), 0))::bigint,
         coalesce(sum(it.amount_cents) filter (where it.status = 'estimado' and it.source <> 'fatura'), 0)::bigint,
         coalesce(sum(it.amount_cents) filter (where it.status = 'agendado'), 0)::bigint,
         string_agg(it.description, ', ' order by it.description)
           filter (where it.is_last and it.source in ('parcela', 'recorrencia'))
    from months ms
    left join items it on it.month = ms.m
   group by ms.m
   order by ms.m
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'fin_expenses_by_bank(date, date)', 'fin_projection_items(date, int, date)', 'fin_projection_summary(date, int, date)']
  loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end;
$$;
