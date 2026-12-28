-- Raiz · Financeiro · Exclusões seguras e id de operação na compra
--
-- Decisão do usuário (08/12/2026), depois do diagnóstico da fase 4:
--
-- 1. Excluir uma compra (ou parcela) não pode deixar uma fatura com valor pago
--    MAIOR que o total que sobra. Antes, a fatura ficava "total R$ 33,34 · pago
--    R$ 100,00 · em aberto R$ 0,00" e o excesso sumia dos cálculos. Agora o
--    banco recusa (exclusao_deixa_fatura_paga_a_mais): exclua ou reduza o
--    pagamento antes.
-- 2. Excluir um "guardar" (ou passá-lo de efetivado para pendente) não pode
--    deixar o cofrinho negativo (antes ficava −R$ 40,00 depois de um resgate).
--    O banco recusa (exclusao_deixa_cofrinho_negativo): exclua o resgate antes.
-- 3. As duas checagens usam a MESMA trava da migração financeiro_concorrencia
--    (por fatura e por cofrinho): uma exclusão e um pagamento/resgate ao mesmo
--    tempo, em duas abas, não passam juntos.
-- 4. fin_register_card_purchase ganha p_id (opcional): quem grava pode
--    escolher o id da compra, conferir por ele depois de uma falha de conexão e
--    nunca duplicar (o mesmo id duas vezes é recusado pela chave primária). A
--    tela continua chamando sem p_id.
--
-- Nenhuma regra de cálculo muda: totais, pago, em aberto e saldos continuam
-- calculados como antes.

-- ---------------------------------------------------------------------------
-- A conta (usuário) foi apagada? Então os registros dela estão saindo em
-- cascata e as checagens abaixo não se aplicam. Só responde sobre a própria
-- conta (ou para o administrador, sem login): não serve para descobrir contas.
-- ---------------------------------------------------------------------------
create or replace function public.fin_owner_gone(p_owner uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select case
    when auth.uid() is not null and p_owner is distinct from auth.uid() then false
    else not exists (select 1 from auth.users u where u.id = p_owner)
  end
$$;
revoke execute on function public.fin_owner_gone(uuid) from public, anon;
grant execute on function public.fin_owner_gone(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Cofrinho sem um lançamento: não pode ficar negativo
-- ---------------------------------------------------------------------------
create or replace function public.fin_check_piggy_without(p_piggy uuid, p_tx uuid)
returns void language plpgsql set search_path = ''
as $$
declare
  v_initial bigint;
  v_ref     date;
  v_balance bigint;
begin
  perform pg_advisory_xact_lock(hashtextextended('fin_piggy:' || p_piggy::text, 0));
  select p.initial_balance_cents, p.reference_date into v_initial, v_ref from public.fin_piggy_banks p where p.id = p_piggy;
  if not found then return; end if;
  select v_initial + coalesce(sum(case when t.kind = 'guardar' then t.amount_cents else -t.amount_cents end), 0)
    into v_balance
    from public.fin_transactions t
   where t.piggy_bank_id = p_piggy and t.id <> p_tx and t.status = 'efetivado' and t.occurred_on > v_ref;
  if v_balance < 0 then
    raise exception 'exclusao_deixa_cofrinho_negativo' using errcode = '23514',
      hint = 'O cofrinho ficaria negativo: esse valor já foi resgatado. Exclua o resgate antes.';
  end if;
end;
$$;
revoke execute on function public.fin_check_piggy_without(uuid, uuid) from public, anon;
grant execute on function public.fin_check_piggy_without(uuid, uuid) to authenticated;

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
    -- guardar efetivado que volta a pendente: o cofrinho não pode ficar negativo
    if tg_op = 'UPDATE' and new.kind = 'guardar' and old.status = 'efetivado' and new.status <> 'efetivado'
       and old.occurred_on > v_piggy_ref then
      perform public.fin_check_piggy_without(old.piggy_bank_id, old.id);
    end if;
    if v_piggy_account is not null and v_piggy_account <> new.account_id then
      raise exception 'cofrinho_de_outra_conta' using errcode = '23514',
        hint = 'Este cofrinho é uma reserva de outra conta.';
    end if;
    if new.kind = 'resgatar' and new.status = 'efetivado' then
      -- um resgate por vez no mesmo cofrinho (duas abas, clique duplo): o
      -- segundo espera o primeiro terminar e confere o saldo já atualizado
      perform pg_advisory_xact_lock(hashtextextended('fin_piggy:' || new.piggy_bank_id::text, 0));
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
    -- um pagamento por vez na mesma fatura (duas abas, clique duplo): o
    -- segundo espera o primeiro terminar e confere o valor em aberto já atualizado
    perform pg_advisory_xact_lock(hashtextextended('fin_invoice:' || new.card_id::text || ':' || new.invoice_month::text, 0));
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


-- Excluir um "guardar" efetivado: o cofrinho não pode ficar negativo.
create or replace function public.fin_transactions_before_delete()
returns trigger language plpgsql set search_path = ''
as $$
declare
  v_ref date;
begin
  if public.fin_owner_gone(old.owner_id) then return old; end if;
  if old.kind = 'guardar' and old.status = 'efetivado' then
    select p.reference_date into v_ref from public.fin_piggy_banks p where p.id = old.piggy_bank_id;
    if v_ref is null or old.occurred_on > v_ref then
      perform public.fin_check_piggy_without(old.piggy_bank_id, old.id);
    end if;
  end if;
  return old;
end;
$$;

drop trigger if exists fin_transactions_before_delete on public.fin_transactions;
create trigger fin_transactions_before_delete
  before delete on public.fin_transactions
  for each row execute function public.fin_transactions_before_delete();

-- ---------------------------------------------------------------------------
-- Excluir parcela (direto ou junto com a compra): a fatura não pode ficar com
-- pago maior que o total que sobra.
-- ---------------------------------------------------------------------------
create or replace function public.fin_installments_before_delete()
returns trigger language plpgsql set search_path = ''
as $$
declare
  v_rest bigint;
  v_paid bigint;
begin
  if public.fin_owner_gone(old.owner_id) then return old; end if;
  perform pg_advisory_xact_lock(hashtextextended('fin_invoice:' || old.card_id::text || ':' || old.invoice_month::text, 0));
  select coalesce(sum(i.amount_cents), 0) into v_rest
    from public.fin_installments i
   where i.card_id = old.card_id and i.invoice_month = old.invoice_month and i.id <> old.id;
  select coalesce(sum(t.amount_cents), 0) into v_paid
    from public.fin_transactions t
   where t.kind = 'pagamento_fatura' and t.card_id = old.card_id and t.invoice_month = old.invoice_month;
  if v_paid > v_rest then
    raise exception 'exclusao_deixa_fatura_paga_a_mais' using errcode = '23514',
      hint = 'A fatura ficaria com pagamento maior que o total. Exclua ou reduza o pagamento da fatura antes.';
  end if;
  return old;
end;
$$;

drop trigger if exists fin_installments_before_delete on public.fin_installments;
create trigger fin_installments_before_delete
  before delete on public.fin_installments
  for each row execute function public.fin_installments_before_delete();

-- ---------------------------------------------------------------------------
-- Compra com id escolhido por quem grava (opcional)
-- ---------------------------------------------------------------------------
drop function if exists public.fin_register_card_purchase(uuid, text, int, bigint, bigint, date, int, date, text, uuid, date);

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
  p_recurrence_month    date default null,
  p_id                  uuid default null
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
    (id, card_id, description, category, purchase_date, installments_total, recurrence_id, recurrence_month)
  values
    (coalesce(p_id, gen_random_uuid()), p_card_id, btrim(p_description), p_category, p_purchase_date, p_installments_total,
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

revoke execute on function public.fin_register_card_purchase(uuid, text, int, bigint, bigint, date, int, date, text, uuid, date, uuid) from public, anon;
grant execute on function public.fin_register_card_purchase(uuid, text, int, bigint, bigint, date, int, date, text, uuid, date, uuid) to authenticated;
