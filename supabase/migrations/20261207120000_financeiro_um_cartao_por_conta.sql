-- Financeiro: um cartão de crédito ativo por conta (07/12/2026).
--
-- A gestão de cartões passou para dentro da conta (aba Cartões removida):
-- cada conta tem no máximo um cartão de crédito ATIVO. Cartões somente
-- débito e cartões já arquivados não contam (continuam no banco com o
-- histórico; a interface não cria mais nenhum dos dois).
--
-- Compatível com os dados existentes: no 2027-dev cada conta tem um cartão
-- de crédito ativo. Se algum banco tiver duas, a criação do índice falha e
-- nada muda — resolva antes (deixe um cartão ativo por conta).

create unique index fin_cards_um_credito_por_conta
  on public.fin_cards (owner_id, account_id)
  where has_credit and not archived and account_id is not null;

comment on index public.fin_cards_um_credito_por_conta is
  'No máximo um cartão de crédito ativo por conta (somente débito e arquivados ficam de fora).';
