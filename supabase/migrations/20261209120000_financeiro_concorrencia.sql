-- Raiz · Financeiro · Concorrência em pagamentos de fatura e resgates de cofrinho
--
-- O gatilho fin_transactions_before_write já recusa pagamento acima do valor
-- em aberto da fatura e resgate acima do saldo do cofrinho. Sem trava, duas
-- gravações AO MESMO TEMPO (duas abas, terminal + tela) poderiam passar juntas,
-- cada uma vendo o valor de antes da outra. Esta migração só acrescenta uma
-- trava por fatura (cartão + mês) e por cofrinho, válida até o fim da
-- transação: a segunda gravação espera a primeira e confere de novo.
--
-- Nenhuma tabela, coluna, regra ou mensagem muda; o resto da função é igual ao
-- da migração financeiro_revisao.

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
