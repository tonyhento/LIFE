# Publicar e usar no celular

**Situação:** publicado em 28/12/2026 em https://life.tonyhento.workers.dev, com o banco `2027-dev`.

O LIFE é um PWA: um endereço **https** serve para Android, iPhone e computador, sem loja de aplicativos. Só arquivos estáticos são publicados; os dados ficam no Supabase.

## 1. Escolher o banco

Copie `.env.example` para `.env.production.local`, com a URL e a chave **pública** do banco que o celular vai usar. Deixe `VITE_AMBIENTE=` vazio, a não ser que seja mesmo o banco de testes. Esse arquivo não vai para o Git.

## 2. Publicar (Cloudflare)

Na pasta do LIFE:

```powershell
npx wrangler login     # abre o navegador; crie ou use a sua conta
npm run check          # testes, migrações e build
npx wrangler deploy    # envia a pasta dist
```

O endereço aparece no final. `wrangler.jsonc` faz qualquer rota abrir o app, e `public/_headers` traz as regras de segurança e impede que o `sw.js` fique velho em cache. Para atualizar, repita os dois últimos comandos; o app mostra "Há uma versão nova do LIFE".

## 3. Supabase

Em *Authentication > URL Configuration*:
- *Site URL*: o endereço publicado;
- *Redirect URLs*: `https://ENDERECO/**` e `http://localhost:5174/**`.

Antes de abrir para a internet, confira também:
- *Allow new users to sign up* desligado, até concluir a seção 5;
- contas de teste com senha forte, ou removidas.

## 4. Instalar

- **Android:** abra no Chrome e toque em *Instalar*.
- **iPhone:** abra no Safari, *Compartilhar > Adicionar à Tela de Início*. O app instalado guarda os dados separado do Safari, então pede o login uma vez.

Os passos aparecem no próprio LIFE, em Ajustes > *Instalar o LIFE*.

## Demonstração

O botão **Ver demonstração**, na tela de entrada, abre o LIFE com dados inventados, sem conta. Ele baixa um Postgres que roda no próprio navegador (PGlite, uns 16 MB, só para quem clica), aplica as migrações do projeto e preenche com a "Ana" (`src/demo/seed.ts`). Não fala com o Supabase e some ao recarregar a página.

Se a publicação não for na Cloudflare, o servidor precisa de:
- `'wasm-unsafe-eval'` no `script-src` da Content-Security-Policy, como em `public/_headers`;
- o tipo `application/wasm` para arquivos `.wasm`.

## 5. Abrir o cadastro

O cadastro está pronto, mas desligado. Para abrir, nesta ordem:

1. Aplique a migração `20270101120000_life_excluir_conta.sql` (docs/BANCOS.md).
2. *Authentication > SMTP*: configure um serviço de e-mail. O padrão do Supabase só envia para a equipe do projeto, então ninguém de fora receberia a confirmação.
3. *Authentication > Sign In / Providers > Email*: **Confirm email** ligado, com a mesma regra de senha (8 ou mais, minúscula, maiúscula e número).
4. *URL Configuration*: o endereço publicado em *Site URL* e em *Redirect URLs* (`https://ENDERECO/**`).
5. Publique a política de privacidade.
6. Ligue *Allow new users to sign up*, ponha `VITE_CADASTRO=aberto` no `.env.production.local` e publique.
7. Teste com um e-mail que não seja seu: criar, confirmar, entrar e excluir a conta.

## O que muda no iPhone

- Não existe botão de instalar automático: é sempre pelo Compartilhar.
- O link de "Esqueci minha senha" abre no Safari. Peça e conclua a recuperação por lá.
- O aparelho não vibra no fim do foco.
- Notificação só funciona com o app instalado, e ainda não foi feita (precisa de um servidor que envie).
