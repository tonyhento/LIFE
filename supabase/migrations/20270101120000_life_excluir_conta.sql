-- LIFE · Etapa 11: a pessoa exclui a própria conta
--
-- Apagar a linha de auth.users leva tudo junto: toda tabela com dono tem
-- "on delete cascade". A função não recebe parâmetro de propósito: só age sobre
-- quem está logado, então não há como apontar para a conta de outra pessoa.
-- Os arquivos enviados (Storage) o app apaga antes, com a permissão da pessoa.

create function public.life_delete_account()
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'sem_login' using errcode = '42501';
  end if;
  delete from auth.users u where u.id = v_uid;
end;
$$;
comment on function public.life_delete_account() is 'LIFE: apaga a conta de quem chama e, em cascata, todos os dados dela.';
revoke execute on function public.life_delete_account() from public, anon;
grant execute on function public.life_delete_account() to authenticated;
