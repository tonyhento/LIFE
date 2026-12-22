# Bancos de testes e de produção

As migrações do LIFE e do Raiz são aplicadas **sempre pela pasta do Raiz**, que guarda o histórico. Os comandos abaixo dizem o banco de destino em cada linha (`--remote=REF`), então não há risco de mirar no errado por engano.

`REF` é o trecho `xxxx` de `https://xxxx.supabase.co` (Project Settings > General).

## 1. Banco de testes (2027-dev)

1. Copie `supabase/migrations/20261222010000_life_base.sql` do LIFE para `supabase/migrations/` do Raiz.
2. Na pasta do Raiz:
   ```powershell
   npx supabase db push --remote=REF_DO_DEV --dry-run   # deve listar só 20261222010000_life_base.sql
   npx supabase db push --remote=REF_DO_DEV
   ```
3. No LIFE, copie `.env.example` para `.env.development.local` e preencha com a URL e a chave que estão no `.env.local` do Raiz. Mantenha `VITE_AMBIENTE=testes`.
4. Em *Authentication > URL Configuration > Redirect URLs*, inclua `http://localhost:5174/**`.
5. Rode `npm run dev`, entre com uma conta de teste e confira:
   - uma tarefa criada no LIFE aparece na Agenda do Raiz, e uma do Raiz aparece no LIFE;
   - com o Wi-Fi desligado, o que você anotar fica como "para enviar" e sobe ao religar;
   - a outra conta de teste não vê nada disso.

Só siga para a produção depois disso.

## 2. Banco de produção (2027-prod)

O plano gratuito permite **2 projetos ativos por pessoa**, somando todas as organizações. Se o limite estiver cheio, pause um projeto que você não usa (dá para reativar em até 90 dias) ou assine o plano Pro.

1. **Criar:** nome `2027-prod`, região *South America (São Paulo)*. Guarde a senha do banco no gerenciador de senhas.
2. **Aplicar as 15 migrações** (14 do Raiz e 1 do LIFE), na pasta do Raiz:
   ```powershell
   npx supabase db push --remote=REF_DO_PROD --dry-run   # deve listar as 15
   npx supabase db push --remote=REF_DO_PROD
   ```
3. **Login**, em *Authentication*:
   - desative *Allow new users to sign up*;
   - senha com 8 ou mais caracteres, com minúscula, maiúscula e número;
   - *Site URL* e *Redirect URLs* com o endereço publicado, quando ele existir.
4. **Conta:** *Users > Add user*, com *Auto Confirm User*. Só a sua conta real, sem contas de teste.
5. **LIFE:** copie `.env.example` para `.env.production.local`, com a URL e a chave pública do `2027-prod` e `VITE_AMBIENTE=` vazio.
6. **Conferir:** *Advisors > Security* sem alertas de RLS.

Não rode `supabase:validar` do Raiz na produção: ele cria e apaga dados de teste.

## Cuidados do plano gratuito

- Projeto com pouco uso por 7 dias pode ser pausado. O uso diário evita isso na produção; o de testes pode precisar ser reativado.
- Não há backup para baixar pelo painel. Use a cópia do LIFE, abaixo.

## Cópia de segurança

**Fazer:** LIFE > Perfil > *Baixar cópia*. Sai um arquivo `life-copia-DATA.json` com tarefas, hábitos, Financeiro, Estudos e a lista de Arquivos. Os documentos em si (PDF, fotos) não vão junto. O arquivo não tem senha: guarde num lugar seguro. Sugestão: uma vez por mês, depois do fechamento financeiro.

**Restaurar** (num banco que já tenha as migrações):
1. Crie a conta em *Authentication > Users* e copie o ID dela.
2. Na pasta do LIFE:
   ```powershell
   node scripts/restaurar-copia.mjs life-copia-2027-01-31.json ID_DA_CONTA | Set-Content restaurar.sql -Encoding utf8
   ```
3. No projeto de **destino**, abra o *SQL Editor*, cole o conteúdo de `restaurar.sql` e rode.

A restauração só acrescenta: não apaga nem altera o que já existe, e rodar duas vezes não duplica. Ela não recoloca os arquivos enviados nem os vínculos deles com Estudos.
