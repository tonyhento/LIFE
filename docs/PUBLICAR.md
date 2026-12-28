# Publicar e usar no celular

**Situação:** preparado, ainda não publicado. A hospedagem abaixo é uma sugestão até o dono confirmar.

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
- *Allow new users to sign up* desligado;
- contas de teste com senha forte, ou removidas.

## 4. Instalar

- **Android:** abra no Chrome e toque em *Instalar*.
- **iPhone:** abra no Safari, *Compartilhar > Adicionar à Tela de Início*. O app instalado guarda os dados separado do Safari, então pede o login uma vez.

Os passos aparecem no próprio LIFE, em Ajustes > *Instalar o LIFE*.

## O que muda no iPhone

- Não existe botão de instalar automático: é sempre pelo Compartilhar.
- O link de "Esqueci minha senha" abre no Safari. Peça e conclua a recuperação por lá.
- O aparelho não vibra no fim do foco.
- Notificação só funciona com o app instalado, e ainda não foi feita (precisa de um servidor que envie).
