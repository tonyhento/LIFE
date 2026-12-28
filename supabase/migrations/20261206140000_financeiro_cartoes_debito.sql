-- Financeiro: cartões com e sem função crédito (05/12/2026).
--
-- Compatível com os dados existentes:
--   * todo cartão já cadastrado continua com função crédito (has_credit = true),
--     com os mesmos dias de fechamento e vencimento e o mesmo limite (inclusive
--     sem limite informado);
--   * nenhuma compra, parcela, fatura, pagamento ou recorrência é alterado.
--
-- Cartão "somente débito": sem limite, sem fechamento e sem vencimento. Não
-- recebe compras no crédito, pagamentos de fatura nem recorrências (o banco
-- recusa com `cartao_sem_credito`). Um cartão com histórico de crédito não
-- pode perder a função crédito (`cartao_com_historico_credito`): para
-- preservar o histórico, ele é arquivado.

alter table public.fin_cards
  add column has_credit boolean not null default true;

comment on column public.fin_cards.has_credit is
  'Tem função crédito? false = somente débito (sem limite, fechamento e vencimento).';

alter table public.fin_cards
  alter column closing_day drop not null,
  alter column due_day drop not null;

alter table public.fin_cards
  add constraint fin_cards_credit_shape check (
       (has_credit and closing_day is not null and due_day is not null)
    or (not has_credit and closing_day is null and due_day is null and limit_cents is null)
  );

-- Sugestão de fatura (mesma regra de antes) só para cartões com crédito.
create or replace function public.fin_invoice_month_for(p_card_id uuid, p_date date)
returns date language plpgsql stable set search_path = ''
as $$
declare
  v_closing_day smallint;
  v_due_day     smallint;
  v_has_credit  boolean;
  v_closing_month date;
begin
  select c.closing_day, c.due_day, c.has_credit into v_closing_day, v_due_day, v_has_credit
    from public.fin_cards c where c.id = p_card_id;
  if not found then
    raise exception 'cartao_nao_encontrado' using errcode = 'P0002';
  end if;
  if not v_has_credit then
    raise exception 'cartao_sem_credito' using errcode = '23514';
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

-- Compras, pagamentos de fatura e recorrências no cartão exigem função crédito.
-- (Cartão de outra conta continua barrado pela chave estrangeira com o dono.)
-- O nome do gatilho faz ele rodar antes dos demais gatilhos "before" da tabela
-- (a ordem é alfabética), para a mensagem ser a do cartão sem crédito.
create or replace function public.fin_require_credit_card()
returns trigger language plpgsql security invoker set search_path = ''
as $$
begin
  if new.card_id is not null and exists (
    select 1 from public.fin_cards c where c.id = new.card_id and not c.has_credit
  ) then
    raise exception 'cartao_sem_credito' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger fin_card_credit_guard
  before insert or update of card_id on public.fin_card_purchases
  for each row execute function public.fin_require_credit_card();

create trigger fin_card_credit_guard
  before insert or update of card_id on public.fin_transactions
  for each row execute function public.fin_require_credit_card();

create trigger fin_card_credit_guard
  before insert or update of card_id on public.fin_recurrences
  for each row execute function public.fin_require_credit_card();

-- Cartão com histórico de crédito não vira "somente débito".
create or replace function public.fin_cards_keep_credit_history()
returns trigger language plpgsql security invoker set search_path = ''
as $$
begin
  if old.has_credit and not new.has_credit and (
       exists (select 1 from public.fin_card_purchases p where p.card_id = old.id)
    or exists (select 1 from public.fin_transactions t where t.card_id = old.id)
    or exists (select 1 from public.fin_recurrences r where r.card_id = old.id)
  ) then
    raise exception 'cartao_com_historico_credito' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger fin_cards_keep_credit_history
  before update of has_credit on public.fin_cards
  for each row execute function public.fin_cards_keep_credit_history();

revoke execute on function public.fin_require_credit_card() from public, anon;
revoke execute on function public.fin_cards_keep_credit_history() from public, anon;
