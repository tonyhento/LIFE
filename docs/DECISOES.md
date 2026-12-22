# Decisões do LIFE

**Definida** = pedida por você · **Provisória** = escolha minha, pode mudar · **Técnica** = consequência do projeto.

## Etapa 1 (21/12/2026)

- **Definida:** repositório próprio (`tonyhento/LIFE`), visual do protótipo, círculos de porcentagem, hábitos em verde e, no celular, o círculo do dia primeiro.
- **Provisória:** mesmo projeto Supabase, mesma conta e mesmo login (e-mail e senha) do Raiz, com cadastro fechado.
- **Provisória:** as tarefas são as do Raiz (`agenda_tasks`), com colunas novas e opcionais. Hábitos, água e preferências ficam em tabelas `life_*`.
- **Técnica:** as migrações são aplicadas pelo Raiz, que guarda o histórico do banco. Dois repositórios fazendo `db push` no mesmo banco entrariam em conflito.
- **Provisória:** um hábito com dia e horário aparece no dia e é o mesmo registro da tela Hábitos. *Pular* não conta como falha.
- **Provisória:** a meta do hábito é por semana. Um dia perdido não zera nada.
- **Provisória:** tarefa com horário e sem duração ocupa 30 minutos no círculo. Meia-noite fica em cima.
- **Provisória:** se dois aparelhos mudarem o mesmo campo sem internet, vale o que chegar ao banco por último.
- **Provisória:** *Sair* encerra só neste aparelho. No Raiz, *Sair* encerra em todos, inclusive no LIFE.
- **Técnica:** o service worker guarda só arquivos do app, nunca dados da conta. A versão nova entra quando você toca em *Atualizar*.
- **Técnica:** o app guarda os últimos 62 dias no aparelho; o histórico completo fica no banco.

## Pendências

| Tema | Situação |
|---|---|
| Aplicar `20261222010000_life_base.sql` no 2027-dev | Depende de você (README) |
| Publicação em https | Destino a definir. Sem ela, o LIFE não instala no celular |
| Banco de desenvolvimento ou de produção | O 2027-dev é de testes. Decidir antes do uso diário |
| Lembretes com o app fechado | O DIEM agenda no próprio celular; um site não consegue. Exige Web Push com servidor |
| Trazer os dados do DIEM | Ele guarda tudo no celular e ainda não exporta |

## Próximas etapas

2. Metas com ritmo, treinos montados, refeições e revisão de domingo
3. Dinheiro completo, pelas mesmas funções do Raiz
4. Leituras e notas
5. Lembretes por Web Push e montagem do dia com IA
