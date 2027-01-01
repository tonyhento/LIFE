# Decisões do LIFE

**Definida** = pedida por você · **Provisória** = escolha minha, pode mudar · **Técnica** = consequência do projeto.

## Etapa 1 (21/12/2026)

- **Definida:** repositório próprio (`tonyhento/LIFE`), visual do protótipo, círculos de porcentagem, hábitos em verde e, no celular, o círculo do dia primeiro.
- **Definida (21/12/2026):** mesmo banco e mesma conta do Raiz (login por e-mail e senha, cadastro fechado).
- **Definida (21/12/2026):** um banco de produção antes de qualquer dado real. O `2027-dev` fica só para testes.
- **Técnica:** `npm run dev` usa o banco de testes e `npm run build` usa o de produção, por arquivos separados. Os testes automáticos não usam nenhum dos dois.
- **Provisória:** as tarefas são as do Raiz (`agenda_tasks`), com colunas novas e opcionais. Hábitos, água e preferências ficam em tabelas `life_*`.
- **Técnica:** as migrações são aplicadas pelo Raiz, que guarda o histórico do banco. Dois repositórios fazendo `db push` no mesmo banco entrariam em conflito.
- **Provisória:** um hábito com dia e horário aparece no dia e é o mesmo registro da tela Hábitos. *Pular* não conta como falha.
- **Substituída (22/12/2026):** a meta semanal do hábito saiu da tela (ver Etapa 2).
- **Provisória:** tarefa com horário e sem duração ocupa 30 minutos no círculo. Meio-dia fica em cima, depois 18h, 0h e 6h (pedido do usuário, 22/12/2026).
- **Provisória:** se dois aparelhos mudarem o mesmo campo sem internet, vale o que chegar ao banco por último.
- **Provisória:** *Sair* encerra só neste aparelho. No Raiz, *Sair* encerra em todos, inclusive no LIFE.
- **Técnica:** o service worker guarda só arquivos do app, nunca dados da conta. A versão nova entra quando você toca em *Atualizar*.
- **Definida (21/12/2026):** cópia de segurança em Perfil, com LIFE e Raiz juntos. Se uma parte falhar, nada é baixado. Toda tabela nova com dono precisa entrar na lista; o `db:verificar` acusa se faltar.
- **Técnica:** o app guarda os últimos 62 dias no aparelho; o histórico completo fica no banco.

## Etapa 2 (22/12/2026)

- **Definida (pedido do usuário):** o site tem as mesmas áreas do protótipo: Metas, Dinheiro, Saúde, Leituras e Notas.
- **Definida:** no celular, as opções do Dinheiro ficam em grade, do mesmo tamanho, como no protótipo.
- **Técnica:** o Dinheiro usa o mesmo serviço e as mesmas funções do banco do Raiz (cópia em `src/raiz`). Mudou a regra lá, copie de novo.
- **Provisória:** o Dinheiro precisa de internet e não guarda cópia no aparelho. Lançar sem conexão poderia gravar um pagamento sobre um saldo que já mudou.
- **Provisória:** transferência, compra, fatura, guardar e resgatar pedem uma conferência. Despesa e receita gravam direto, como no Raiz.
- **Provisória:** cadastros (contas, cartões, cofrinhos, contas fixas, investimentos) continuam só no Raiz.
- **Definida (pedido do usuário, 22/12/2026):** Metas e Hábitos no formato do vídeo. Metas: círculo geral e uma barra por área; ritmo, próximo passo e ligações ficam dentro da meta. Hábitos: grade dos últimos 7 dias e círculo de hoje, sem meta semanal, para "meta" querer dizer uma coisa só.
- **Provisória:** a média das metas limita cada uma a 100%. O ritmo esperado é proporcional ao prazo. Em dezembro, uma meta nova vai até o fim do ano seguinte e já conta a partir de hoje.
- **Provisória:** treinos sem carga nem descanso e refeições só para marcar, como no DIEM.
- **Provisória:** na anotação rápida, só vira dinheiro o que tem centavos, "R$", "reais" ou um verbo claro (`recebi 200`). `estudar capítulo 3` continua tarefa.
- **Desfeita (pedido do usuário, 22/12/2026):** Arquivos saiu do LIFE e continua no Raiz, com tudo o que já foi enviado. Antes: Arquivos do Raiz também no LIFE. São as mesmas pastas, no mesmo armazenamento: o que muda em um aparece no outro. Sem migração.
- **Pendente:** limite mensal de Lazer, revisão de domingo e lembretes não foram feitos nesta etapa.

## Etapa 3 (22/12/2026)

- **Definida (pedido do usuário):** a área Treino virou Saúde. No banco, a chave continua `treino`, para nenhum registro antigo mudar. A tarefa de Saúde diz o que é (água, treino, corrida, sono ou outra coisa) e concluí-la já faz o registro.
- **Definida (pedido do usuário):** corridas com distância e tempo alimentam as metas.
- **Definida (pedido do usuário):** dá para criar áreas. Ficam em `life_settings.areas`, e o item guarda o nome. Tirar da lista não muda o que já usa a área.
- **Provisória:** "Correr 5 km" vale pela maior corrida (2 km = 40%). Para somar tudo, use *Km somados*; acima de 42,2 km, o nome já sugere a soma.
- **Provisória:** reabrir a tarefa desfaz o registro de água, treino e corrida. O sono anotado fica.
- **Provisória:** meta de treinos conta dias, então o treino montado e a tarefa do mesmo dia contam uma vez.
- **Provisória:** tarefa de Saúde atrasada, adiantada ou sem data passa para o dia em que foi feita.
- **Provisória:** anotar uma corrida conclui a tarefa e o hábito de corrida que estavam em aberto no dia.
- **Definida (pedido do usuário):** o Resumo do Dinheiro segue o vídeo (para onde foi, últimas movimentações com desenho). O campo Anotar saiu desta página. Disponível, A pagar e Guardado saíram do Resumo (pedido do usuário): ficam em Contas, Lançamentos e Reservas.
- **Definida (pedido do usuário):** Hoje e Início seguem o vídeo. Hoje: lista com horário e área, campo de nova tarefa embaixo e, ao lado, o progresso com os horários do dia (o círculo de 24 horas fica só no Início). Início: hábitos da semana, metas, dinheiro e saúde em quadros.
- **Provisória:** adiar, pular, foco e editar ficam nos três pontos da linha. O campo de nova tarefa sempre cria tarefa, no dia que está aberto.
- **Definida (pedido do usuário):** o campo Anotar saiu de todas as telas. A anotação rápida fica só no botão + do celular.
- **Definida (pedido do usuário):** no celular, o botão + muda conforme a página. No Dinheiro, ele traz os tipos de lançamento e as seções, que saíram da tela. A anotação rápida continua como última opção (e é o que o + abre no Início e no Perfil).
- **Definida (pedido do usuário):** a linha com as setas do mês saiu do Dinheiro. O mês é escolhido no subtítulo.
- **Definida (pedido do usuário):** o cronômetro abre só na área Estudo. Treino (tipo Treino ou nome como "Academia") abre os exercícios do dia; marcar todos conclui a tarefa.
- **Provisória:** nas outras áreas, tocar no nome abre a edição.
- **Definida (pedido do usuário):** Saúde em duas colunas iguais, sem os quatro círculos do topo; os quadros de cada linha têm a mesma altura.
- **Definida (pedido do usuário):** treino é um registro só. Hábito de treino, exercícios em Saúde, tarefa de academia e Início marcam e desmarcam juntos no mesmo dia.
- **Provisória:** dia sem treino montado marca só o hábito e a tarefa. Se o treino do dia está ligado a um hábito de corrida, marcar pede km e tempo.
- **Definida (pedido do usuário):** dá para mudar o horário de um hábito só num dia (`life_habit_times`); o padrão não muda. Tocar no horário abre a troca. Sem a migração, o resto sincroniza normalmente.
- **Definida (pedido do usuário):** hábito do tipo Meta de água é o mesmo registro dos copos: bater a meta marca, cair abaixo desmarca, e marcar completa a água do dia.
- **Provisória:** desmarcar o hábito de água tira o último copo (volta a 250 ml abaixo da meta).
- **Definida (pedido do usuário):** a página Dinheiro passou a se chamar Financeiro (`/financeiro`; o endereço antigo redireciona).
- **Definida (pedido do usuário):** o botão muda com a seção: Lançar em Resumo e Lançamentos, Nova conta em Contas, Nova reserva em Reservas. Contas e reservas são criadas e editadas aqui, com as regras do Raiz. A Projeção fica sem botão até o usuário escolher (sugestão: Conta fixa).
- **Definida:** conta com histórico não é excluída, só arquivada.
- **Provisória:** pagar uma fatura acima do que está lançado cria uma compra única ("Compras da fatura", categoria à escolha) com a diferença e, depois, o pagamento. O gasto conta uma vez, no mês em que a fatura é paga.
- **Definida (pedido do usuário):** tocar num mês da Projeção mostra as linhas que formam os valores.
- **Definida (pedido do usuário):** despesa e receita têm situação Realizada ou Pendente. Pendente não mexe no saldo nem em Entrou/Saiu; "Paguei" ou "Recebi" realiza. Data futura começa como pendente.
- **Provisória:** marcar como paga antes da data muda a data para hoje; depois da data, ela fica como está.
- **Definida (pedido do usuário):** compra no crédito mostra sozinha o vencimento e o valor da fatura em que cai.
- **Definida (pedido do usuário):** datas em DD/MM/AA em todo o app, com campo e calendário próprios (o nativo segue o idioma do navegador).
- **Definida (pedido do usuário):** o mês do Financeiro troca com uma seta de cada lado, como no Raiz. Substitui a lista do subtítulo.
- **Definida (pedido do usuário):** compra aberta pelo cartão de uma conta já vem com o cartão escolhido, sem as outras opções. Vale também para Pagar fatura, Guardar e Resgatar.
- **Provisória:** compra "Todo mês" usa a recorrência do Raiz. Quando o dia chega, o LIFE lança a compra na fatura ao ser aberto (uma por mês, garantido pelo banco). Encerrar fica em Contas. Excluir um mês pula só aquele mês; excluir pelo Raiz sem pular faz a compra voltar.
- **Definida (pedido do usuário):** botões de opção com cantos pouco arredondados e mais próximos.
- **Definida (pedido do usuário):** em Outros dá para criar uma categoria. Ela existe enquanto algum lançamento a usa; não há cadastro separado.
- **Definida:** compra feita em outro mês aparece em Lançamentos e no Resumo do mês em que cai na fatura, no dia do vencimento. Enquanto a fatura não é paga, a linha diz "falta pagar".
- **Definida (pedido do usuário):** conta negativa e fatura vencida em aberto aparecem em Atenção, no Resumo, e no Início. Sem problema, o quadro não aparece.
- **Definida (pedido do usuário):** o quadro Atenção pode ser minimizado. Fica o número de avisos, e a escolha é guardada no aparelho.
- **Definida (pedido do usuário):** no mês atual, o Resumo e o Início mostram "Saldo hoje", a soma das contas, no lugar de "Sobrou". Nos outros meses continua entrou menos saiu.
- **Definida (pedido do usuário):** Lançamentos tem filtro com as categorias usadas no mês. Receita, transferência e pagamento de fatura não são gasto e aparecem só em Todas.
- **Definida (pedido do usuário):** meta que não tem valor não pede número. "Só alcançar" é o padrão (menos em Dinheiro) e termina quando a pessoa marca. Ligada a um hábito, avança pelos dias marcados em relação aos previstos no prazo, até 99%.
- **Definida (pedido do usuário):** concluir um hábito ou tarefa da área Leitura com a quantidade no nome ("Ler 20 páginas") avança o livro aberto, e reabrir volta. Com mais de um livro aberto, pergunta qual foi e quantas páginas, ao marcar e ao desmarcar.
- **Definida (pedido do usuário):** treinos aparecem na ordem da semana, de segunda a domingo, em todas as listas. Sem dia certo, ficam no fim.
- **Definida (pedido do usuário):** nada sai nem entra antes da confirmação. "Saiu" soma despesas realizadas e faturas pagas no mês do pagamento, dividido pelas categorias das compras. Muda a regra anterior (mês da fatura, paga ou não) e difere do "Despesas por banco" do Raiz.
- **Definida (pedido do usuário):** o quadro Falta confirmar, no Resumo, mostra faturas, contas e receitas em aberto do mês, com "Já paguei" e "Já recebi". A fatura abre o formulário para escolher a conta. No mês atual entram também as contas atrasadas do mês anterior.
- **Provisória:** despesa e receita têm "Todo mês" (recorrência do Raiz, com quantidade opcional de meses). Cada mês espera a confirmação; encerrar fica em Contas.
- **Definida (pedido do usuário):** a meta tem uma lista de passos para marcar. Na meta sem número, eles somam 90% em partes iguais, e o teste final ("Passei") dá os 10% que faltam. Ele só aparece com todos os passos concluídos; um passo novo fecha o teste de novo. Nas outras metas, os passos são só uma lista. O próximo passo antigo virou o primeiro da lista.
- **Definida (pedido do usuário):** Notas mostra só a nota aberta (opção C do protótipo). O nome dela, no topo, abre as outras. No celular, a lista é uma tela e a nota, outra, com a barra de formatar no lugar das abas.
- **Definida (pedido do usuário):** `/` abre os comandos, como no Notion, com bloco de código. Dá para excluir a nota aberta ou qualquer uma da lista: a lixeira pergunta no próprio lugar e o aviso tem Desfazer.
- **Definida:** a nota continua em texto, no campo `body` de sempre, agora em Markdown. Sem migração, e as notas antigas abrem iguais.
- **Provisória:** cada bloco é um campo próprio, então a seleção com o mouse não passa de um bloco para o outro. Ctrl+Z desfaz mudanças entre blocos.
- **Provisória:** "Nova nota" reaproveita uma nota ainda em branco, para não juntar vazias.
- **Definida (pedido do usuário):** notas dentro de notas, como subpastas (`life_notes.parent_id`). Não há um tipo "pasta": a nota que tem outras dentro faz esse papel e ganha o ícone. As de dentro aparecem logo abaixo do título, o caminho fica no topo e a lista abre em árvore.
- **Provisória:** o ícone de pasta, no topo, cria uma nota aqui dentro ou move a nota. O "+" cria sempre no primeiro nível.
- **Definida:** excluir uma nota com outras dentro pergunta se vai tudo ou só ela; nesse caso, as de dentro sobem um nível. O banco nunca apaga em cascata: na dúvida, a nota volta ao primeiro nível.
- **Definida (pedido do usuário):** blocos recolhíveis na mesma página, como no Notion: texto ou título com setinha, um dentro do outro, com qualquer bloco dentro. Listas também aceitam níveis.
- **Provisória:** no Markdown, o recolhível é `▾` (aberto) ou `▸` (fechado) no começo da linha, e cada nível são dois espaços. Aberto ou fechado fica salvo na nota.
- **Provisória:** o atalho é `>>`, porque `>` já é citação. Excluir um recolhível leva o que está dentro (Ctrl+Z, ou a seta da barra no celular, desfaz).
- **Definida (pedido do usuário):** o círculo do Início vai das 0h às 23:59. Atividade que passa da meia-noite para ali e continua no círculo do dia seguinte. O sono começa quando a última atividade acaba.
- **Definida (pedido do usuário):** o sono é anotado por "Fui dormir" e "Acordei" (`life_days.bed_time`), e o círculo passa a mostrar esse horário. Continua sendo o da noite que terminou no dia.
- **Provisória:** a tarefa que vira a noite aparece também na lista e nos horários do dia seguinte ("desde ontem, 21:00", "até 02:00"), sem contar no progresso dele: ela conta só no dia em que começou.
- **Definida (pedido do usuário):** Leituras segue a meta de livros lidos (a que está valendo ou a próxima), e não um número próprio. O andamento é por livro concluído, não por página. Conta a data em que terminou; o que for concluído até 31 dias antes de a meta começar também entra nela, se nenhuma outra meta de livros já o conta. O "Livros por ano" do Perfil só vale quando não há meta.
- **Correção:** guardar no mesmo dia em que a reserva foi criada não entrava no saldo dela, porque o banco só soma o que vem depois da data de referência, e a reserva nascia com a de hoje. Agora ela nasce com a de ontem ou, sem valor inicial, com a de um ano antes. Transferir, guardar e resgatar também avisam quando o saldo informado da conta já inclui o dia.
- **Definida (pedido do usuário):** todo hábito do dia aparece na lista de atividades (Início e Hoje), inclusive o que não tem dia escolhido, que vale todos os dias. O horário pode ser mudado só naquele dia. Em Hábitos, o quadrado de um dia fora dos marcados fica apagado, e o cadastro tem o botão "Todo dia".
- **Definida (pedido do usuário):** nos quadrados dos hábitos, verde é feito, vazio é o que falta, listrado é pulado e cinza é dia sem aquele hábito, com legenda. Hoje e o cinza marcam num toque (o que for feito fora do dia entra na lista e na conta de hoje). Pulado e dia que passou em branco abrem as opções: fiz, pulei (com motivo opcional) ou deixar em aberto. O motivo fica em `life_habit_logs.note`.
- **Definida (pedido do usuário):** Perfil virou Ajustes, no formato da imagem que ele enviou: Partes do painel, Você e as suas metas diárias, Aparência, Conta e dados. Desligar uma parte só a tira do menu e do Início (`life_settings.hidden`); o endereço continua abrindo.
- **Provisória:** ano das metas, treinos por semana, livros e guardar por mês não são digitados ali: vêm de Metas, dos dias dos treinos, da meta de livros e do plano mensal das reservas. O nome (`life_settings.display_name`) vale só no LIFE; o do Raiz não muda.
- **Provisória:** trocar a senha pede a atual e vale também no Raiz (mesma conta).
- **Definida (pedido do usuário, 28/12/2026):** o LIFE é o projeto principal. O Raiz fica arquivado: arquivos guardados, sem andamento. Nada foi apagado do banco: Estudos e Arquivos continuam lá e entram na cópia de segurança.
- **Técnica:** as 14 migrações do Raiz vieram para `supabase/migrations`, com as mesmas versões, e o LIFE passou a guardar o histórico do banco. Os testes não dependem mais da pasta `2027`. `src/raiz` manteve o nome, mas agora é código do LIFE e pode ser editado.
- **Provisória (28/12/2026, celular):** Android e iPhone usam o mesmo PWA, sem app de loja. O LIFE mostra como instalar em cada aparelho, uma vez no celular e sempre em Ajustes. Efeitos de passar o mouse só valem onde há mouse.
- **Definida (28/12/2026):** publicado na Cloudflare, em https://life.tonyhento.workers.dev, usando o banco `2027-dev`, que passa a ser o de uso real, com a conta pessoal do usuário.
- **Correção (28/12/2026):** o app instalado não abria (`ERR_FAILED`). A Cloudflare redireciona `/index.html` para `/`, e o navegador recusa página guardada a partir de redirecionamento. O service worker agora guarda uma cópia limpa e substitui sozinho a versão com defeito.
- **Definida (pedido do usuário, 28/12/2026):** depois de entrar, se a conta ainda não tem nome no LIFE, ele pergunta como a pessoa quer ser chamada (dá para deixar para depois; pergunta de novo no próximo login). Em Ajustes, tocar no nome troca. O login continua por e-mail e senha.
- **Definida (pedido do usuário, 28/12/2026):** os campos de valor do Financeiro (e da meta de dinheiro guardado) põem ponto e vírgula sozinhos. `1500` continua sendo mil e quinhentos reais: o ponto entra ao digitar e os centavos se completam ao sair do campo. Ponto digitado no fim vale como vírgula.
- **Definida (pedido do usuário, 28/12/2026):** na barra do celular, o + fica sempre no centro, com o mesmo espaço dos dois lados. Se as áreas ligadas couberem (até três, com Ajustes), tudo fica direto na barra e o Mais some. Com só o Financeiro ligado, entram Lançamentos e Ajustes, e o + do Início oferece os lançamentos.
- **Provisória:** a anotação rápida só dá exemplos das partes ligadas; ela continua entendendo todas.
- **Definida (pedido do usuário, 28/12/2026):** a Projeção conta só o que falta. Pagamento parcial de fatura, conta paga antes ou receita recebida antes já mexeram no saldo, então saem do mês futuro. A janela do mês mostra o que já foi pago. O cálculo usa o `open_cents` que o banco já devolvia; não há migração nova.
- **Definida (pedido do usuário, 28/12/2026):** "Gastos por categoria", no Resumo e no Início, soma as mesmas linhas de Lançamentos (compra no crédito entra quando é feita). Substitui a divisão do pagamento da fatura pelas categorias, que mostrava R$ 7,31 onde havia R$ 42,58 em compras. Entrou, Saiu e Saldo não mudam: só o que mexeu nas contas.
- **Provisória:** compra parcelada entra na categoria pelo valor total no mês da compra, e cada parcela aparece de novo no mês da fatura, igual à lista de Lançamentos. Por isso não se soma a categoria de um mês com a do outro.
- **Correção (28/12/2026):** abrir o app no meio de uma publicação podia guardar a página no lugar do JavaScript, e a tela ficava vazia para sempre naquele aparelho. Agora o `sw.js` recusa esse arquivo, conserta sozinho quem já está assim, e `public/abrir.js` busca a versão certa quando um arquivo não carrega. Erro dentro de uma tela mostra uma mensagem com Recarregar. Nenhum desses caminhos apaga dados da pessoa.
- **Definida (pedido do usuário, 28/12/2026):** tocar no treino do dia também oferece Pular treino, com motivo opcional (a tarefa de treino vai para amanhã). Os exemplos da anotação rápida ficam em grade de três por linha, todos do mesmo tamanho. O Mais do celular usa uma grade de nove pontos no lugar dos três pontinhos. No celular, as opções dos formulários ficam em colunas iguais.
- **Definida (pedido do usuário, 29/12/2026):** reserva pode ser excluída, e o que há nela volta para a conta em que ela fica. Reserva fora das contas pergunta para qual conta volta e sugere a última que guardou. A devolução é um resgate, não uma receita. Os lançamentos antigos ficam, sem opção de excluir, para o saldo não mudar depois. Migração `20261229120000_life_excluir_reserva.sql`.
- **Definida:** reservas arquivadas aparecem no fim de Reservas, com Abrir.
- **Definida (pedido do usuário, 01/01/2027):** qualquer pessoa pode criar a própria conta, com confirmação por e-mail. Substitui o cadastro fechado. Fica desligado (`VITE_CADASTRO`) até os passos de docs/PUBLICAR.md.
- **Definida (01/01/2027):** continua no Supabase por enquanto; depois passa para um PostgreSQL próprio, junto com o app de treino.
- **Técnica:** excluir a conta fica em Ajustes, pede a senha e a palavra EXCLUIR e apaga tudo no banco, em cascata.

## Pendências

| Tema | Situação |
|---|---|
| Publicação em https | Destino a definir. Sem ela, o LIFE não instala no celular |
| Criar o `2027-prod` | Bloqueado pelo limite de 2 projetos gratuitos ativos (docs/BANCOS.md) |
| Lembretes com o app fechado | O DIEM agenda no próprio celular; um site não consegue. Exige Web Push com servidor |
| Trazer os dados do DIEM | Ele guarda tudo no celular e ainda não exporta |

## Próximas etapas

3. Revisão de domingo e limite mensal de Lazer
4. Lembretes por Web Push e montagem do dia com IA
