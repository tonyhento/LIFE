# LIFE

Seu dia, seus hábitos e suas metas num lugar só, no computador e no celular.
Site em formato de aplicativo (PWA): instala na tela inicial e funciona sem internet.

O LIFE usa **o mesmo banco e a mesma conta do Raiz**. A tarefa criada aqui aparece na Agenda do Raiz, e vice-versa.

React 19 · TypeScript · Vite 8 · Supabase

## O que já funciona (etapa 1)

- **Início:** círculo de 24 horas em que cada tarefa com horário é uma fatia, que acende quando você conclui; círculos de Hoje, Hábitos, Semana e Água.
- **Hoje:** tarefas do dia, atrasadas e sem data; concluir, levar para amanhã, editar, excluir, navegar entre os dias.
- **Foco:** toque no nome da tarefa. 15, 25, 50 minutos ou o tempo que você digitar.
- **Hábitos e rotinas:** meta por semana, dias, horário e duração. A rotina (ex.: Trabalho) ocupa o dia sem contar nos círculos.
- **Anotar:** `dentista amanhã 15h`, `serviço 8h às 12h`, `água 500`. Mostra o resultado antes de salvar.
- **Sem internet:** tudo continua funcionando. O que mudar sobe sozinho quando a conexão volta.

## Rodar no computador

Precisa do Node 22.22 ou mais novo.

```bash
npm install
npm run dev        # http://localhost:5174
```

Sem `.env.local`, aparece **Abrir demonstração local**: dá para usar tudo, com os dados só naquele navegador.

### Ligar na sua conta

1. **Aplicar a migração no banco** (uma vez). O histórico de migrações fica no repositório do Raiz, então aplique por lá:
   1. Copie `supabase/migrations/20261222010000_life_base.sql` para `supabase/migrations/` do Raiz.
   2. Na pasta do Raiz, rode `npx supabase db push`, com as mesmas opções que você já usa, e confira se só essa migração está na lista.
2. **Copiar o `.env.local` do Raiz** para a pasta do LIFE. Os nomes e os valores são os mesmos.
3. Reinicie o `npm run dev` e entre com o e-mail e a senha do Raiz.
4. Para a recuperação de senha funcionar aqui, inclua `http://localhost:5174/nova-senha` em *Authentication > URL Configuration > Redirect URLs* no Supabase.

A migração só acrescenta. `agenda_tasks` ganha colunas opcionais e quatro tabelas novas (`life_*`) são criadas, cada uma visível só para o dono.

## Instalar no celular

O navegador só instala um PWA por um endereço **https**. O destino da publicação ainda não foi decidido. Depois de publicar:

- **Android (Chrome):** Perfil > *Instalar o LIFE*, ou menu ⋮ > *Adicionar à tela inicial*.
- Inclua o endereço publicado nas *Redirect URLs* do Supabase.
- O servidor precisa devolver `index.html` para qualquer rota e não pode guardar `sw.js` em cache.

Para ver no celular antes disso, sem instalar: `npm run dev -- --host` e abra o endereço *Network*, na mesma rede Wi-Fi.

## Comandos

| Comando | O que faz |
|---|---|
| `npm run dev` | Servidor de desenvolvimento |
| `npm test` | Testes das regras, das telas, do uso sem internet e do acesso ao banco |
| `npm run db:verificar` | Aplica a migração num Postgres em memória e confere o isolamento entre contas |
| `npm run build` | Gera `dist/`, com o service worker |
| `npm run check` | Tudo acima, mais o lint |

## Onde fica cada coisa

```
src/
  data/
    types.ts         o que é cada coisa (comece por aqui)
    day.ts           regras do dia: itens, progresso, semana, fatias do círculo
    capture.ts       entende o texto da anotação rápida
    changes.ts       aplicar e desfazer mudanças
    store.ts         cópia no aparelho, fila sem internet e sincronização
    remote.ts        leitura e gravação no Supabase
    LifeProvider.tsx liga tudo às telas
  pages/             Início, Hoje, Hábitos, Perfil e login
  ui/                círculos, linhas, janelas e formulários
  auth/              conta (a mesma do Raiz)
sw-plugin.ts         gera o service worker no build
supabase/migrations  migração do LIFE
docs/DECISOES.md     decisões e pendências
```

## Privacidade

- Só a chave pública do Supabase vai para o navegador; o app recusa chaves administrativas.
- As políticas do banco (RLS) garantem que cada conta só acessa o que é dela.
- Para funcionar sem internet, há uma cópia dos seus dados no aparelho. **Sair** apaga essa cópia.
