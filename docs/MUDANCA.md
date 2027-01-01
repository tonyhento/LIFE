# Mudar do Supabase para o PostgreSQL do servidor

Situação em 01/01/2027: o LIFE em uso está em https://life.tonyhento.workers.dev, com o Supabase. O de https://hentony.duckdns.org:3200 tem login e banco próprios. Até a virada, ninguém cria dados no segundo.

`scripts/mudar-de-banco.sh` copia as contas (mesmo e-mail e mesma senha) e os dados, só lendo a origem. Ou grava tudo e confere, ou não grava nada. Não copia os documentos que foram enviados pelo Raiz; a lista deles vai.

## 1. Preparar

- Publicar esta versão no servidor com `VITE_ARQUIVOS=nao`.
- Backup diário do banco do servidor, com restauração testada e uma cópia fora dele.
- Senha do banco do Supabase. Se não tiver, *Database > Settings > Reset database password*. O app não usa essa senha, então ninguém cai.

## 2. Ensaiar

Num banco separado, com a mesma estrutura do banco do LIFE e sem dados:

```bash
DESTINO="postgresql:///life_ensaio" bash scripts/mudar-de-banco.sh
```

Anotar quanto demorou e apagar o banco de ensaio: ele tem dados reais.

## 3. Virar

1. Pedir a todos que abram o LIFE com internet e esperem aparecer **Sincronizado**.
2. Travar o banco antigo, no *SQL Editor* do Supabase:
   ```sql
   revoke usage on schema public from public, anon, authenticated;
   select has_schema_privilege('authenticated', 'public', 'usage') as ainda_aberto;  -- precisa dar false
   ```
3. Backup do banco do servidor e cópia final, igual ao ensaio, com o banco de verdade em `DESTINO`.
4. Entrar com a sua conta no endereço novo e conferir tarefas, saldo e notas.
5. Trocar a versão da Cloudflare pelo aviso de mudança, no PowerShell, na pasta do LIFE:
   ```powershell
   $env:VITE_NOVO_ENDERECO="https://hentony.duckdns.org:3200"
   npm run build
   npx wrangler deploy
   Remove-Item Env:VITE_NOVO_ENDERECO
   ```
6. Avisar todo mundo do endereço novo.

**Deu errado antes do passo 5?** Destrave o Supabase e tudo volta a ser como era:

```sql
grant usage on schema public to public, anon, authenticated;
```

Depois que alguém usar o endereço novo, não volte atrás: o que foi anotado lá não existe no Supabase.

## 4. Depois

Guardar o Supabase travado por 30 dias. Um aparelho que ficou sem internet pode aparecer com mudanças não enviadas; o aviso de mudança mostra quantas.
