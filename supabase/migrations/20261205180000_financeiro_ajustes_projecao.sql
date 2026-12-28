-- ~/2027 — ajuste da projeção (05/12/2026)
-- Compras à vista (1x) no cartão deixam de aparecer como "última parcela" e
-- não entram em "termina" na projeção: só parcelamentos com 2 ou mais parcelas.
-- A assinatura e as colunas da função continuam iguais; só is_last muda.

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
           (i.installments_total > 1 and i.number = i.installments_total) as is_last,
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

revoke execute on function public.fin_projection_items(date, int, date) from public, anon;
grant execute on function public.fin_projection_items(date, int, date) to authenticated;
