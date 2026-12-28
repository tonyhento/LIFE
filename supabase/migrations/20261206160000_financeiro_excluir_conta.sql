-- Financeiro: excluir conta sem histórico (05/12/2026).
--
-- Uma conta só pode ser excluída quando não tem lançamentos (como origem ou
-- destino), cofrinhos nem recorrências. Cartões que a tinham como conta
-- pagadora sugerida continuam, sem conta sugerida — tudo numa única operação,
-- para não deixar o cartão sem vínculo se a exclusão falhar.
-- Nada muda nos dados existentes.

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
  update public.fin_cards set payment_account_id = null where payment_account_id = p_account_id;
  delete from public.fin_accounts where id = p_account_id;
end;
$$;

revoke execute on function public.fin_delete_account(uuid) from public, anon;
grant execute on function public.fin_delete_account(uuid) to authenticated;
