-- LIFE · Etapa 10: excluir reserva
--
-- Excluir devolve o que está guardado e tira a reserva do app para sempre.
-- * Sem nenhum lançamento, a linha é apagada. Se ela fica dentro de uma conta,
--   o valor volta sozinho para o disponível.
-- * Com lançamentos, o valor sai num resgate de hoje e a linha fica marcada em
--   deleted_at, só para o histórico continuar batendo. O nome fica livre.
-- Nada disso conta como receita: o dinheiro só muda de lugar.

alter table public.fin_piggy_banks add column deleted_at timestamptz,
  add constraint fin_piggy_banks_deleted_archived check (deleted_at is null or archived);
comment on column public.fin_piggy_banks.deleted_at is 'LIFE: excluída pela pessoa; a linha fica só pelo histórico. Sempre arquivada.';

drop index public.fin_piggy_banks_name_idx;
create unique index fin_piggy_banks_name_idx on public.fin_piggy_banks (owner_id, lower(btrim(name))) where deleted_at is null;

create function public.fin_delete_piggy(p_piggy_id uuid, p_account_id uuid, p_today date)
returns bigint language plpgsql security invoker set search_path = ''
as $$
declare
  v_piggy   public.fin_piggy_banks;
  v_account uuid;
  v_ref     date;
  v_balance bigint;
begin
  if p_today is null or p_today not between current_date - 1 and current_date + 1 then
    raise exception 'data_invalida' using errcode = '22023';
  end if;
  -- a mesma trava de guardar e resgatar: duas abas não devolvem duas vezes
  perform pg_advisory_xact_lock(hashtextextended('fin_piggy:' || p_piggy_id::text, 0));
  select * into v_piggy from public.fin_piggy_banks p where p.id = p_piggy_id and p.deleted_at is null for update;
  if not found then
    raise exception 'reserva_nao_encontrada' using errcode = 'P0002';
  end if;

  -- o que ainda não aconteceu não moveu dinheiro
  delete from public.fin_transactions t where t.piggy_bank_id = p_piggy_id and t.kind = 'resgatar' and (t.status <> 'efetivado' or t.occurred_on > p_today);
  delete from public.fin_transactions t where t.piggy_bank_id = p_piggy_id and t.kind = 'guardar' and (t.status <> 'efetivado' or t.occurred_on > p_today);

  select b.balance_cents into v_balance from public.fin_piggy_balances(p_today) b where b.piggy_bank_id = p_piggy_id;

  if not exists (select 1 from public.fin_transactions t where t.piggy_bank_id = p_piggy_id)
     and (v_piggy.account_id is not null or v_balance = 0) then
    delete from public.fin_piggy_banks p where p.id = p_piggy_id;
    return v_balance;
  end if;

  if v_balance > 0 then
    v_account := coalesce(v_piggy.account_id, p_account_id);
    select a.reference_date into v_ref from public.fin_accounts a where a.id = v_account for update;
    if not found then
      raise exception 'escolha_a_conta' using errcode = '22023';
    end if;
    insert into public.fin_transactions (kind, account_id, piggy_bank_id, amount_cents, occurred_on, description)
    values ('resgatar', v_account, p_piggy_id, v_balance, p_today, left('Reserva excluída: ' || v_piggy.name, 120));
    -- saldo informado hoje: o banco só soma o que vem depois, então a devolução entra no próprio saldo informado
    if v_piggy.account_id is null and v_ref >= p_today then
      update public.fin_accounts a set initial_balance_cents = a.initial_balance_cents + v_balance where a.id = v_account;
    end if;
  end if;

  update public.fin_piggy_banks p set archived = true, monthly_plan_cents = 0, deleted_at = now() where p.id = p_piggy_id;
  return v_balance;
end;
$$;
revoke execute on function public.fin_delete_piggy(uuid, uuid, date) from public, anon;
grant execute on function public.fin_delete_piggy(uuid, uuid, date) to authenticated;

-- Mexer num lançamento de reserva excluída faria o dinheiro sumir.
create function public.fin_deleted_piggy_guard()
returns trigger language plpgsql set search_path = ''
as $$
declare
  v_row public.fin_transactions := case when tg_op = 'DELETE' then old else new end;
begin
  -- sem login (administrador) ou com a conta sendo apagada, a regra não se aplica
  if auth.uid() is not null and not public.fin_owner_gone(v_row.owner_id)
     and exists (select 1 from public.fin_piggy_banks p where p.id = v_row.piggy_bank_id and p.deleted_at is not null) then
    raise exception 'reserva_excluida' using errcode = '23514';
  end if;
  return v_row;
end;
$$;
create trigger fin_deleted_piggy_guard before insert or update or delete on public.fin_transactions
  for each row execute function public.fin_deleted_piggy_guard();
-- E a exclusão não volta atrás por fora da função.
create function public.fin_keep_deleted_piggy()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if auth.uid() is not null and old.deleted_at is not null then
    raise exception 'reserva_excluida' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger fin_keep_deleted_piggy before update on public.fin_piggy_banks
  for each row execute function public.fin_keep_deleted_piggy();
