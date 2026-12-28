# LIFE

Seu dia, seus hábitos e suas metas num lugar só, no computador e no celular.
Site em formato de aplicativo (PWA): instala na tela inicial e funciona sem internet.

É o projeto principal. O **Raiz** (pasta `2027`), que veio antes, está arquivado desde 28/12/2026: o LIFE herdou dele a conta, o banco, as tarefas e o Financeiro, e não depende mais da pasta dele.

React 19 · TypeScript · Vite 8 · Supabase

## O que já funciona

- **Início:** círculo de 24 horas em que cada tarefa com horário é uma fatia, que acende quando você conclui (vai das 0h às 23:59: o que passa da meia-noite continua no círculo do dia seguinte, e o sono começa quando a última atividade acaba); círculos de Hoje, Hábitos, Metas e Água; hábitos da semana, metas, dinheiro do mês, saúde, leitura e notas.
- **Hoje:** tarefas do dia, atrasadas e sem data; concluir, levar para amanhã, editar, excluir, navegar entre os dias.
- **Foco:** toque no nome de uma tarefa da área Estudo (treino abre os exercícios do dia; as outras, a edição). 15, 25, 50 minutos ou o tempo que você digitar.
- **Hábitos e rotinas:** o que você repete. Grade dos últimos 7 dias e o círculo de hoje. Rotina ocupa o dia, mas não conta nos círculos.
- **Metas:** o que você quer alcançar. Um círculo geral e uma barra por meta; tocar na meta abre o andamento. Pode ser em número, em porcentagem, ou se atualizar sozinha: corridas, treinos, água, sono, um hábito, livros lidos ou dinheiro guardado. "Correr 5 km" já se preenche pelo nome.
- **Financeiro:** Resumo, Lançamentos, Contas, Reservas e Projeção. Lança despesa, receita, transferência, compra no crédito, pagamento de fatura, guardar e resgatar. Precisa de internet. Contas, cartões, reservas e contas fixas são cadastrados aqui. Investimentos, por enquanto, só para consulta. O que ainda não foi pago fica em Falta confirmar e só conta depois do "Já paguei".
- **Saúde:** água, sono (quando dormiu e quando acordou), treinos montados, corridas (distância e tempo) e refeições do dia. Uma tarefa de Saúde pode ser água, treino, corrida ou sono, e concluí-la já faz o registro. Na anotação rápida: `corrida 2km 20min`.
- **Áreas:** além das de fábrica, você cria as suas em *+ Nova área* (lista em Ajustes).
- **Leituras:** página atual, livros concluídos na meta e lista do que quer ler. O número vem da meta de livros lidos que está valendo ou, se não há, da próxima; sem meta, de Ajustes.
- **Notas:** a nota ocupa a tela; as outras ficam no nome dela, com busca. `/` abre os comandos (títulos, listas, tarefas, código com cores, citação, destaque, divisor), e `#`, `-`, `1.`, `[]`, `>`, `!`, ` ``` ` e `---` valem como atalho. `>>` cria um recolhível (setinha que esconde o conteúdo na mesma página), com texto ou título, um dentro do outro; Tab e Shift+Tab mudam o nível. Qualquer nota pode ter outras dentro, como uma pasta, em quantos níveis quiser. Salva sozinha, em Markdown. Excluir fica na lixeira, na nota e na lista.
- **Botão + do celular:** muda conforme a página (no Financeiro, lança e troca de seção). Em *Anotação rápida*: `dentista amanhã 15h`, `água 500`, `li 12`, `dormi 7h30`, `mercado 45,90`. Mostra o resultado antes de salvar; dinheiro abre o formulário para conferir.
- **Cópia de segurança:** em Ajustes, baixa num arquivo tudo o que é seu, inclusive o que ficou guardado do Raiz.
- **Sem internet:** tudo continua funcionando, menos Financeiro. O que mudar sobe sozinho quando a conexão volta.

## Rodar no computador

Precisa do Node 22.22 ou mais novo.

```bash
npm install
npm run dev        # http://localhost:5174
```

Sem `.env.local`, aparece **Abrir demonstração local**: dá para usar tudo, com os dados só naquele navegador.

### Ligar no banco

São dois bancos:

| Banco | Para quê | Arquivo |
|---|---|---|
| `2027-dev` | testes, só dados fictícios | `.env.development.local` |
| `2027-prod` | seus dados reais | `.env.production.local` |

O passo a passo está em [docs/BANCOS.md](docs/BANCOS.md). Com o banco de testes, a tela mostra **Banco de testes** ao lado da sincronização.

## Instalar no celular

O navegador só instala um PWA por um endereço **https**. O destino ainda não foi confirmado; o passo a passo preparado está em [docs/PUBLICAR.md](docs/PUBLICAR.md). Depois de publicar:

- **iPhone (Safari):** *Compartilhar > Adicionar à Tela de Início*.
- **Android (Chrome):** Ajustes > *Instalar o LIFE*, ou menu ⋮ > *Adicionar à tela inicial*.
- Inclua o endereço publicado nas *Redirect URLs* do Supabase.
- O servidor precisa devolver `index.html` para qualquer rota e não pode guardar `sw.js` em cache.

Para ver no celular antes disso, sem instalar: `npm run dev -- --host` e abra o endereço *Network*, na mesma rede Wi-Fi.

## Comandos

| Comando | O que faz |
|---|---|
| `npm run dev` | Servidor de desenvolvimento |
| `npm test` | Testes das regras, das telas, do uso sem internet e do acesso ao banco. |
| `npm run db:verificar` | Aplica todas as migrações num Postgres em memória e confere o isolamento entre contas |
| `npm run build` | Gera `dist/`, com o service worker |
| `node scripts/restaurar-copia.mjs` | Transforma a cópia baixada em SQL para recolocar os dados (docs/BANCOS.md) |
| `npm run check` | Tudo acima, mais o lint |

## Onde fica cada coisa

```
src/
  data/
    types.ts         o que é cada coisa (comece por aqui)
    day.ts           regras do dia: itens, progresso, semana, fatias do círculo
    capture.ts       entende o texto da anotação rápida
    blocks.ts        blocos e comandos das notas (Markdown)
    areas.ts         regras de metas, saúde, leituras e notas
    money.ts         totais do mês e gravação sem duplicar
    changes.ts       aplicar e desfazer mudanças
    store.ts         cópia no aparelho, fila sem internet e sincronização
    remote.ts        leitura e gravação no Supabase
    LifeProvider.tsx liga tudo às telas
  pages/             uma por área do menu, mais Ajustes (Perfil.tsx) e login
  raiz/              regras e serviço do Financeiro, herdados do Raiz
  ui/                círculos, linhas, janelas e formulários
  auth/              conta
sw-plugin.ts         gera o service worker no build
supabase/migrations  todas as migrações do banco, inclusive as herdadas do Raiz
docs/BANCOS.md       bancos de testes e de produção, passo a passo
docs/DECISOES.md     decisões e pendências
```

## Privacidade

- Só a chave pública do Supabase vai para o navegador; o app recusa chaves administrativas.
- As políticas do banco (RLS) garantem que cada conta só acessa o que é dela.
- Para funcionar sem internet, há uma cópia dos seus dados no aparelho. **Sair** apaga essa cópia.
