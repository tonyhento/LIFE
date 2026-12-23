import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { beforeEach, expect, it, vi } from 'vitest'
import { AppRoutes } from './App'
import { AuthProvider } from './auth/AuthProvider'

beforeEach(() => {
  window.scrollTo = vi.fn() as never
  window.matchMedia = vi.fn(() => ({ matches: false })) as never
  // jsdom não implementa <dialog>
  HTMLDialogElement.prototype.showModal = function () { this.open = true }
  HTMLDialogElement.prototype.close = function () { this.open = false }
})
const open = (path = '/', demo = true) => {
  if (demo) localStorage.setItem('life:demo', '1')
  render(<MemoryRouter initialEntries={[path]}><AuthProvider client={null}><AppRoutes /></AuthProvider></MemoryRouter>)
  return userEvent.setup()
}

it('sem conta vai para Entrar', async () => {
  const u = open('/habitos', false)
  expect(screen.getByRole('heading', { name: 'Entrar' })).toBeInTheDocument()
  await u.click(screen.getByRole('button', { name: 'Abrir demonstração local' }))
  expect(await screen.findByRole('heading', { name: 'Hábitos' })).toBeInTheDocument()
})
it('anotar cria a tarefa, concluir e desfazer', async () => {
  const u = open('/hoje')
  await u.type(screen.getByRole('textbox', { name: 'Nova tarefa' }), 'dentista 15h{Enter}')
  expect(screen.getByText('0 de 1 feitas', { exact: false })).toBeInTheDocument(); expect(screen.getByText('1 faltando')).toBeInTheDocument(); expect(screen.getByRole('button', { name: 'Mudar horário: 15:00, Dentista' })).toBeInTheDocument()
  await u.click(screen.getByRole('checkbox', { name: 'Concluir: Dentista' }))
  expect(screen.getByRole('checkbox', { name: 'Reabrir: Dentista' })).toBeChecked()
  await u.click(screen.getByRole('button', { name: 'Desfazer' }))
  expect(screen.getByRole('checkbox', { name: 'Concluir: Dentista' })).not.toBeChecked()
  await u.click(screen.getByRole('button', { name: 'Opções de Dentista' })); await u.click(screen.getByRole('button', { name: 'Passar para amanhã' }))
  expect(screen.queryByRole('checkbox', { name: 'Concluir: Dentista' })).toBeNull()
  await u.click(screen.getByRole('button', { name: 'Próximo dia' }))
  expect(screen.getByRole('checkbox', { name: 'Concluir: Dentista' })).toBeInTheDocument()
  // sem dia no texto, vai para o dia aberto; valor em dinheiro aqui continua tarefa
  await u.type(screen.getByRole('textbox', { name: 'Nova tarefa' }), 'mercado 45,90{Enter}'); expect(screen.getByRole('checkbox', { name: 'Concluir: mercado 45,90' })).toBeInTheDocument()
})
it('hábito com horário é um registro só: marcar em Hoje marca em Hábitos', async () => {
  const u = open('/habitos')
  await u.click(screen.getByRole('button', { name: 'Novo hábito' }))
  const d = screen.getByRole('dialog')
  await u.type(within(d).getByLabelText('Nome'), 'Treinar')
  for (const n of ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom']) await u.click(within(d).getByRole('button', { name: n }))
  await u.click(within(d).getByRole('button', { name: 'Salvar' }))
  expect(screen.getByText('0/1')).toBeInTheDocument()
  await u.click(screen.getAllByRole('link', { name: /Hoje/ })[0])
  await u.click(screen.getByRole('checkbox', { name: 'Concluir: Treinar' }))
  await u.click(screen.getAllByRole('link', { name: 'Hábitos' })[0])
  expect(screen.getByText('1/1')).toBeInTheDocument()
})
it('rotina exige dias; foco abre pelo nome e conclui', async () => {
  const u = open('/habitos')
  await u.click(screen.getByRole('button', { name: 'Novo hábito' }))
  await u.click(screen.getByRole('radio', { name: 'Rotina' }))
  await u.type(screen.getByLabelText('Nome'), 'Trabalho')
  await u.click(screen.getByRole('button', { name: 'Salvar' }))
  expect(screen.getByRole('alert')).toHaveTextContent('Escolha em quais dias')
  await u.click(screen.getByRole('button', { name: 'Cancelar' }))
  await u.click(screen.getAllByRole('link', { name: /Hoje/ })[0])
  await u.type(screen.getByRole('textbox', { name: 'Nova tarefa' }), 'estudar React{Enter}')
  await u.click(screen.getByRole('button', { name: 'Começar com foco: Estudar React' }))
  await u.click(screen.getByRole('button', { name: 'Iniciar' }))
  expect(screen.getByRole('button', { name: 'Pausar' })).toBeInTheDocument()
  await u.click(screen.getByRole('button', { name: 'Concluir tarefa' }))
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(screen.getByRole('checkbox', { name: 'Reabrir: Estudar React' })).toBeChecked()
})

it('metas: cria, atualiza e leva o próximo passo para hoje', async () => {
  const u = open('/metas')
  await u.click(screen.getByRole('button', { name: 'Nova meta' }))
  const d = within(screen.getByRole('dialog'))
  await u.click(d.getByRole('button', { name: 'Salvar' })); expect(d.getByRole('alert')).toHaveTextContent('Dê um nome')
  await u.type(d.getByLabelText('Meta'), 'Conseguir vaga'); await u.type(d.getByLabelText('Quero chegar em'), '60'); await u.type(d.getByLabelText('De quê'), 'candidaturas')
  await u.type(d.getByLabelText(/Próximo passo/), 'Enviar 2 candidaturas'); await u.click(d.getByRole('button', { name: 'Salvar' }))
  await u.click(screen.getByRole('button', { name: 'Conseguir vaga, Pessoal, 0%' }))
  await u.type(screen.getByLabelText('Quanto já fiz (candidaturas)'), '15'); await u.click(screen.getByRole('button', { name: 'Atualizar' }))
  expect(screen.getByText('15 de 60 candidaturas')).toBeInTheDocument(); expect(screen.getAllByText('25%').length).toBeGreaterThan(1)
  await u.click(screen.getByRole('button', { name: 'Levar para hoje' })); await u.click(screen.getAllByRole('link', { name: /Hoje/ })[0])
  expect(screen.getByRole('checkbox', { name: 'Concluir: Enviar 2 candidaturas' })).toBeInTheDocument()
})
it('meta sem número anda em porcentagem', async () => {
  const u = open('/metas')
  await u.click(screen.getByRole('button', { name: 'Nova meta' })); await u.type(screen.getByLabelText('Meta'), 'Inglês fluente'); await u.click(screen.getByRole('button', { name: 'Salvar' }))
  await u.click(screen.getByRole('button', { name: 'Inglês fluente, Pessoal, 0%' })); await u.type(screen.getByLabelText(/Quanto já avancei/), '30'); await u.click(screen.getByRole('button', { name: 'Atualizar' }))
  expect(screen.getByText('30% concluído')).toBeInTheDocument()
})
it('saúde: treino concluído marca o hábito; sono e refeições ficam salvos', async () => {
  const u = open('/habitos')
  await u.click(screen.getByRole('button', { name: 'Novo hábito' })); await u.type(screen.getByLabelText('Nome'), 'Treinar'); await u.click(screen.getByRole('button', { name: 'Salvar' }))
  await u.click(screen.getAllByRole('link', { name: 'Saúde' })[0]); await u.click(screen.getByRole('button', { name: 'Novo treino' }))
  const d = within(screen.getByRole('dialog'))
  await u.type(d.getByLabelText('Nome'), 'Costas'); await u.type(d.getByLabelText(/Exercícios/), 'Remada{Enter}Puxada'); expect(d.getByText('Concluir este treino já marca: Treinar.')).toBeInTheDocument(); await u.click(d.getByRole('button', { name: 'Salvar' }))
  await u.click(screen.getByRole('checkbox', { name: 'Remada' })); await u.click(screen.getByRole('checkbox', { name: 'Puxada' }))
  expect(screen.getByText('Treino concluído')).toBeInTheDocument(); expect(screen.getByText('1/1')).toBeInTheDocument()
  await u.click(screen.getByRole('button', { name: 'Anotar sono' })); await u.click(screen.getByRole('button', { name: '15 minutos a menos' })); expect(screen.getByText('média 7h45')).toBeInTheDocument()
  await u.click(screen.getByRole('checkbox', { name: 'Almoço' })); expect(screen.getByText('1 de 4')).toBeInTheDocument()
  await u.click(screen.getAllByRole('link', { name: 'Hábitos' })[0]); expect(screen.getByText('1/1')).toBeInTheDocument()
})
it('leituras: páginas pela anotação e conclusão do livro', async () => {
  const u = open('/leituras')
  await u.click(screen.getByRole('button', { name: 'Livro' })); await u.type(screen.getByLabelText('Título'), 'Dom Casmurro'); await u.type(screen.getByLabelText('Total de páginas'), '30'); await u.click(screen.getByRole('button', { name: 'Salvar' }))
  await u.click(screen.getByRole('button', { name: 'Adicionar nesta página' })); await u.click(screen.getByRole('button', { name: 'Anotação rápida' })); await u.type(screen.getByRole('textbox', { name: 'Anotar' }), 'li 12{Enter}'); expect(screen.getByText('página 12 de 30')).toBeInTheDocument()
  await u.click(screen.getByRole('button', { name: 'Mais 10 páginas em Dom Casmurro' })); await u.click(screen.getByRole('button', { name: 'Mais 10 páginas em Dom Casmurro' }))
  expect(screen.getByText('1 de 12 no ano')).toBeInTheDocument()
})
it('notas: salva ao trocar de nota, sem apertar nada', async () => {
  const u = open('/notas')
  await u.click(screen.getByRole('button', { name: 'Nova nota' })); await u.type(screen.getByLabelText('Título da nota'), 'Compras'); await u.type(screen.getByLabelText('Texto da nota'), 'arroz')
  await u.click(screen.getByRole('button', { name: 'Nova nota' })); expect(screen.getByLabelText('Texto da nota')).toHaveValue('')
  await u.click(screen.getByRole('link', { name: /Compras/ })); expect(screen.getByLabelText('Texto da nota')).toHaveValue('arroz')
})
it('Financeiro na demonstração explica que precisa da conta', () => { open('/financeiro'); expect(screen.getByRole('heading', { name: 'O Financeiro usa os dados do Raiz' })).toBeInTheDocument() })

it('correr 5 km: a meta se preenche pelo nome e anda quando a corrida é anotada', async () => {
  const u = open('/metas')
  await u.click(screen.getByRole('button', { name: 'Nova meta' })); await u.type(screen.getByLabelText('Meta'), 'Correr 5km')
  expect(screen.getByLabelText('Quero chegar em (km)')).toHaveValue('5'); expect(screen.queryByLabelText('De quê')).toBeNull(); expect(screen.getByRole('radio', { name: 'Saúde' })).toBeChecked()
  await u.click(screen.getByRole('button', { name: 'Salvar' }))
  await u.click(screen.getByRole('button', { name: 'Adicionar nesta página' })); await u.click(screen.getByRole('button', { name: 'Anotação rápida' })); await u.type(screen.getByRole('textbox', { name: 'Anotar' }), 'corrida 2km - 20min'); expect(screen.getByText('Saúde: corrida de 2 km em 20 min, feita hoje')).toBeInTheDocument(); await u.keyboard('{Enter}')
  expect(screen.getByText('2 km em 20 min. Correr 5km: 40%')).toBeInTheDocument()
  await u.click(screen.getByRole('button', { name: 'Correr 5km, Saúde, 40%' })); expect(screen.getByText('2 de 5 km')).toBeInTheDocument(); expect(screen.getByText(/10:00 por km/)).toBeInTheDocument()
  await u.click(screen.getByRole('button', { name: 'Anotar corrida' })); const d = within(screen.getByRole('dialog', { name: 'Anotar corrida' }))
  await u.click(d.getByRole('button', { name: 'Salvar' })); expect(d.getByRole('alert')).toHaveTextContent('Quantos quilômetros')
  await u.type(d.getByLabelText('Quantos km'), '5'); await u.type(d.getByLabelText('Minutos'), '32'); await u.click(d.getByRole('button', { name: 'Salvar' })); expect(screen.getByText('Concluída')).toBeInTheDocument()
})
it('tarefa de saúde: água soma, corrida pergunta e sono anota', async () => {
  const u = open('/hoje')
  const add = async (kind: string, more?: () => Promise<void>) => { await u.click(screen.getByRole('button', { name: 'Criar com mais detalhes' })); await u.click(screen.getByRole('radio', { name: 'Saúde' })); await u.click(screen.getByRole('radio', { name: kind })); await more?.(); await u.click(screen.getByRole('button', { name: 'Salvar' })) }
  await add('Água', () => u.click(screen.getByRole('radio', { name: '500 ml' }))); await add('Corrida', () => u.type(screen.getByLabelText(/Quantos km/), '3')); await add('Sono')
  await u.click(screen.getByRole('checkbox', { name: 'Concluir: Beber água' })); expect(screen.getByText('Feita: +500 ml de água')).toBeInTheDocument()
  await u.click(screen.getByRole('checkbox', { name: 'Concluir: Correr' })); expect(screen.getByLabelText('Quantos km')).toHaveValue('3'); await u.click(screen.getByRole('button', { name: 'Cancelar' })); expect(screen.getByRole('checkbox', { name: 'Concluir: Correr' })).not.toBeChecked()
  await u.click(screen.getByRole('checkbox', { name: 'Concluir: Correr' })); await u.type(screen.getByLabelText('Minutos'), '20'); await u.click(screen.getByRole('button', { name: 'Salvar' })); expect(screen.getByRole('checkbox', { name: 'Reabrir: Correr' })).toBeChecked()
  await u.click(screen.getByRole('checkbox', { name: 'Concluir: Anotar o sono' })); const h = screen.getByLabelText('Horas'); await u.clear(h); await u.type(h, '7'); await u.click(screen.getByRole('button', { name: 'Salvar' }))
  await u.click(screen.getAllByRole('link', { name: 'Saúde' })[0]); expect(screen.getByText('500')).toBeInTheDocument(); expect(screen.getByText('3 km em 20 min')).toBeInTheDocument(); expect(screen.getByText('média 7h')).toBeInTheDocument()
})
it('área nova: criada na tarefa, aparece nas metas', async () => {
  const u = open('/hoje')
  await u.click(screen.getByRole('button', { name: 'Criar com mais detalhes' })); await u.type(screen.getByLabelText('Nome'), 'Visitar a avó')
  await u.click(screen.getByRole('radio', { name: '+ Nova área' })); await u.type(screen.getByLabelText('Nome da nova área'), 'Família{Enter}'); expect(screen.getByRole('radio', { name: 'Família' })).toBeChecked()
  await u.click(screen.getByRole('button', { name: 'Salvar' })); expect(screen.getByText('Família')).toBeInTheDocument()
  await u.click(screen.getAllByRole('link', { name: 'Metas' })[0]); await u.click(screen.getByRole('button', { name: 'Nova meta' })); expect(screen.getByRole('radio', { name: 'Família' })).toBeInTheDocument()
})
it('Início: marca o hábito da semana e abre a meta tocada', async () => {
  const u = open('/')
  await u.click(screen.getByRole('button', { name: 'Novo hábito' })); await u.type(screen.getByLabelText('Nome'), 'Ler'); await u.click(screen.getByRole('button', { name: 'Salvar' }))
  await u.click(screen.getByRole('checkbox', { name: 'Ler, hoje' })); expect(screen.getByText('1 de 1 hoje')).toBeInTheDocument()
  await u.click(screen.getAllByRole('link', { name: 'Metas' })[0]); await u.click(screen.getByRole('button', { name: 'Nova meta' })); await u.type(screen.getByLabelText('Meta'), 'Inglês'); await u.click(screen.getByRole('button', { name: 'Salvar' }))
  await u.click(screen.getAllByRole('link', { name: 'Início' })[0]); await u.click(screen.getByRole('button', { name: 'Inglês, Pessoal, 0%' })); expect(screen.getByRole('dialog', { name: 'Inglês' })).toBeInTheDocument()
})
it('o botão + muda conforme a página', async () => {
  const u = open('/')
  const plus = () => u.click(screen.getByRole('button', { name: 'Adicionar nesta página' }))
  const go = (name: string) => u.click(screen.getAllByRole('link', { name })[0])
  await plus(); expect(screen.getByRole('textbox', { name: 'Anotar' })).toBeInTheDocument(); await u.click(screen.getByRole('button', { name: 'Fechar' }))
  await go('Saúde'); await plus(); await u.click(screen.getByRole('button', { name: '+250 ml de água' })); expect(screen.getByText('250')).toBeInTheDocument()
  for (const [page, action, title] of [['Hoje', 'Nova tarefa', 'Nova tarefa'], ['Metas', 'Nova meta', 'Nova meta'], ['Hábitos', 'Novo hábito', 'Novo hábito ou rotina']]) {
    await go(page); await plus(); await u.click(within(screen.getByRole('dialog', { name: page })).getByRole('button', { name: action }))
    expect(screen.queryByRole('dialog', { name: page })).toBeNull(); expect(screen.getByRole('dialog', { name: title })).toBeInTheDocument(); await u.click(screen.getByRole('button', { name: 'Cancelar' }))
  }
})
it('cronômetro só em Estudo; Academia abre os exercícios do dia e concluir todos conclui a tarefa', async () => {
  const u = open('/hoje')
  for (const t of ['academia 18h', 'dentista 15h', 'estudar React 20h']) await u.type(screen.getByRole('textbox', { name: 'Nova tarefa' }), `${t}{Enter}`)
  expect(screen.getByRole('button', { name: 'Começar com foco: Estudar React' })).toBeInTheDocument(); expect(screen.getByRole('button', { name: 'Editar: Dentista' })).toBeInTheDocument()
  await u.click(screen.getByRole('button', { name: 'Ver exercícios: Academia' })); await u.click(screen.getByRole('button', { name: 'Montar treino' }))
  await u.type(screen.getByLabelText('Nome'), 'Costas'); await u.type(screen.getByLabelText('Exercícios, um por linha'), 'Remada{Enter}Puxada'); await u.click(screen.getByRole('button', { name: 'Salvar' }))
  await u.click(screen.getByRole('checkbox', { name: 'Remada' })); expect(screen.getByText('1 de 2')).toBeInTheDocument(); await u.click(screen.getByRole('checkbox', { name: 'Puxada' })); await u.click(screen.getByRole('button', { name: 'Pronto' }))
  expect(screen.getByRole('checkbox', { name: 'Reabrir: Academia' })).toBeChecked()
  // tirar um exercício reabre a tarefa
  await u.click(screen.getByRole('button', { name: 'Ver exercícios: Academia' })); await u.click(screen.getByRole('checkbox', { name: 'Puxada' })); await u.click(screen.getByRole('button', { name: 'Fechar' }))
  expect(screen.getByRole('checkbox', { name: 'Concluir: Academia' })).not.toBeChecked()
})
it('Treinar como hábito: marcar em Hábitos, Hoje ou Saúde vale em todos', async () => {
  const u = open('/habitos')
  const go = (name: string) => u.click(screen.getAllByRole('link', { name })[0])
  await u.click(screen.getByRole('button', { name: 'Novo hábito' })); await u.type(screen.getByLabelText('Nome'), 'Treinar')
  expect(screen.getByRole('radio', { name: 'Saúde' })).toBeChecked(); expect(screen.getByRole('radio', { name: 'Treino da academia' })).toBeChecked()
  for (const d of ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom']) await u.click(screen.getByRole('button', { name: d }))
  await u.click(screen.getByRole('button', { name: 'Salvar' }))
  await go('Saúde'); await u.click(screen.getByRole('button', { name: 'Novo treino' })); const w = within(screen.getByRole('dialog', { name: 'Novo treino' }))
  await u.type(w.getByLabelText('Nome'), 'Perna'); await u.type(w.getByLabelText(/Exercícios/), 'Agachamento 4x6-8{Enter}Stiff 3x10'); for (const d of ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom']) await u.click(w.getByRole('button', { name: d }))
  await u.click(w.getByRole('button', { name: 'Salvar' }))
  await go('Hoje'); await u.type(screen.getByRole('textbox', { name: 'Nova tarefa' }), 'Academia{Enter}')
  // Hábitos -> exercícios e tarefa
  await go('Hábitos'); await u.click(screen.getByRole('checkbox', { name: 'Treinar, hoje' }))
  await go('Saúde'); expect(screen.getByRole('checkbox', { name: 'Stiff 3x10' })).toBeChecked()
  await go('Hoje'); expect(screen.getByRole('checkbox', { name: 'Reabrir: Academia' })).toBeChecked(); expect(screen.getByRole('checkbox', { name: 'Reabrir: Treinar' })).toBeChecked()
  // tirar um exercício -> desfaz nos outros; refazer pela tarefa -> marca nos outros
  await go('Saúde'); await u.click(screen.getByRole('checkbox', { name: 'Stiff 3x10' }))
  await go('Hábitos'); expect(screen.getByRole('checkbox', { name: 'Treinar, hoje' })).not.toBeChecked()
  await go('Hoje'); await u.click(screen.getByRole('checkbox', { name: 'Concluir: Academia' })); expect(screen.getByRole('checkbox', { name: 'Reabrir: Treinar' })).toBeChecked()
  await go('Saúde'); expect(screen.getByRole('checkbox', { name: 'Stiff 3x10' })).toBeChecked(); expect(screen.getByText('1/7')).toBeInTheDocument()
})
it('horário só de hoje: o padrão do hábito não muda', async () => {
  const u = open('/habitos')
  await u.click(screen.getByRole('button', { name: 'Novo hábito' })); await u.type(screen.getByLabelText('Nome'), 'Treinar'); for (const d of ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom']) await u.click(screen.getByRole('button', { name: d }))
  await u.type(screen.getByLabelText('Horário'), '19:00'); await u.click(screen.getByRole('button', { name: 'Salvar' })); await u.click(screen.getAllByRole('link', { name: 'Hoje' })[0])
  await u.click(screen.getByRole('button', { name: 'Mudar horário: Treinar, 19:00' })); expect(screen.getByText('Vale só para hoje. Nos outros dias continua às 19:00.')).toBeInTheDocument()
  const t = screen.getByLabelText('Horário de hoje'); await u.clear(t); await u.type(t, '17:30'); await u.click(screen.getByRole('button', { name: 'Salvar' })); expect(screen.getByRole('button', { name: 'Mudar horário: 17:30, Treinar' })).toBeInTheDocument()
  await u.click(screen.getByRole('button', { name: 'Próximo dia' })); expect(screen.getByRole('button', { name: 'Mudar horário: 19:00, Treinar' })).toBeInTheDocument(); await u.click(screen.getByRole('button', { name: 'Voltar para hoje' }))
  await u.click(screen.getByRole('button', { name: 'Mudar horário: 17:30, Treinar' })); await u.click(screen.getByRole('button', { name: 'Voltar para 19:00' })); expect(screen.getByRole('button', { name: 'Mudar horário: 19:00, Treinar' })).toBeInTheDocument()
})
it('Beber água como hábito: os copos marcam o hábito e o hábito completa os copos', async () => {
  const u = open('/habitos')
  const go = (name: string) => u.click(screen.getAllByRole('link', { name })[0])
  await u.click(screen.getByRole('button', { name: 'Novo hábito' })); await u.type(screen.getByLabelText('Nome'), 'Beber 2 litros de água'); expect(screen.getByRole('radio', { name: 'Meta de água' })).toBeChecked(); await u.click(screen.getByRole('button', { name: 'Salvar' }))
  const box = () => screen.getByRole('checkbox', { name: 'Beber 2 litros de água, hoje' })
  await go('Saúde'); await u.click(screen.getByRole('button', { name: '2000 ml' })); await go('Hábitos'); expect(box()).toBeChecked()
  await go('Saúde'); await u.click(screen.getByRole('button', { name: '500 ml' })); await go('Hábitos'); expect(box()).not.toBeChecked()
  await u.click(box()); await go('Saúde'); expect(screen.getByRole('button', { name: '2000 ml' })).toHaveAttribute('aria-pressed', 'true')
})
