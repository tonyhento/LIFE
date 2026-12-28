-- Financeiro: conta à qual o cartão pertence (05/12/2026).
--
-- `account_id` = conta dona do cartão (gestão em Contas → Gerenciar cartões).
-- É diferente de `payment_account_id` (conta pagadora sugerida da fatura).
--
-- Compatível com os dados existentes: os cartões já cadastrados ficam SEM
-- conta (account_id vazio) — o vínculo antigo de conta pagadora não define a
-- conta dona. A pessoa associa cada um manualmente; até lá, compras e faturas
-- continuam acessíveis em Cartões. Nada mais muda.

alter table public.fin_cards
  add column account_id uuid;

comment on column public.fin_cards.account_id is
  'Conta à qual o cartão pertence (vazio = cartão ainda sem conta). Diferente de payment_account_id (conta pagadora sugerida).';

-- Mesmo dono: não dá para ligar um cartão à conta de outra pessoa.
alter table public.fin_cards
  add constraint fin_cards_account_fk foreign key (owner_id, account_id) references public.fin_accounts (owner_id, id);

create index fin_cards_account_idx on public.fin_cards (owner_id, account_id);

-- Excluir conta: só sem lançamentos, cofrinhos e recorrências. Os cartões da
-- conta continuam (sem conta, com compras, parcelas e faturas) e os que a
-- tinham como pagadora sugerida ficam sem sugestão — tudo numa operação.
create or replace function public.fin_delete_account(p_account_id uuid)
returns void language plpgsql security invoker set search_path = ''
as $$
begin
  if not exists (select 1 from public.fin_accounts a where a.id = p_account_id) then
    raise exception 'conta_nao_encontrada' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.fin_transactions t where t.account_id = p_account_id or t.to_account_id = p_account_id)
     or exists (select 1 from public.fin_piggy_banks p where p.account_id = p_account_id)
     or exists (select 1 from public.fin_recurrences r where r.account_id = p_account_id) then
    raise exception 'conta_com_historico' using errcode = '23503';
  end if;
  update public.fin_cards set account_id = null where account_id = p_account_id;
  update public.fin_cards set payment_account_id = null where payment_account_id = p_account_id;
  delete from public.fin_accounts where id = p_account_id;
end;
$$;
