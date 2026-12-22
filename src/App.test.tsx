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
  await u.type(screen.getByRole('textbox', { name: 'Anotar' }), 'dentista 15h{Enter}')
  expect(screen.getByRole('button', { name: 'Editar Dentista' })).toBeInTheDocument()
  await u.click(screen.getByRole('checkbox', { name: 'Concluir: Dentista' }))
  expect(screen.getByRole('checkbox', { name: 'Reabrir: Dentista' })).toBeChecked()
  await u.click(screen.getByRole('button', { name: 'Desfazer' }))
  expect(screen.getByRole('checkbox', { name: 'Concluir: Dentista' })).not.toBeChecked()
  await u.click(screen.getByRole('button', { name: 'Amanhã' }))
  expect(screen.queryByRole('checkbox', { name: 'Concluir: Dentista' })).toBeNull()
  await u.click(screen.getByRole('button', { name: 'Próximo dia' }))
  expect(screen.getByRole('checkbox', { name: 'Concluir: Dentista' })).toBeInTheDocument()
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
  await u.type(screen.getByRole('textbox', { name: 'Anotar' }), 'estudar React{Enter}')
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
  await u.type(d.getByLabelText('Nome'), 'Costas'); await u.type(d.getByLabelText(/Exercícios/), 'Remada{Enter}Puxada'); await u.click(d.getByRole('radio', { name: 'Treinar' })); await u.click(d.getByRole('button', { name: 'Salvar' }))
  await u.click(screen.getByRole('checkbox', { name: 'Remada' })); await u.click(screen.getByRole('checkbox', { name: 'Puxada' }))
  expect(screen.getByText('Treino concluído. Hábito marcado')).toBeInTheDocument(); expect(screen.getByText('1 de 1 na semana')).toBeInTheDocument()
  await u.click(screen.getByRole('button', { name: 'Anotar sono' })); await u.click(screen.getByRole('button', { name: '15 minutos a menos' })); expect(screen.getByText('7h45 de 8h')).toBeInTheDocument()
  await u.click(screen.getByRole('checkbox', { name: 'Almoço' })); expect(screen.getByText('1 de 4 hoje')).toBeInTheDocument()
  await u.click(screen.getAllByRole('link', { name: 'Hábitos' })[0]); expect(screen.getByText('1/1')).toBeInTheDocument()
})
it('leituras: páginas pela anotação e conclusão do livro', async () => {
  const u = open('/leituras')
  await u.click(screen.getByRole('button', { name: 'Livro' })); await u.type(screen.getByLabelText('Título'), 'Dom Casmurro'); await u.type(screen.getByLabelText('Total de páginas'), '30'); await u.click(screen.getByRole('button', { name: 'Salvar' }))
  await u.type(screen.getByRole('textbox', { name: 'Anotar' }), 'li 12{Enter}'); expect(screen.getByText('página 12 de 30')).toBeInTheDocument()
  await u.click(screen.getByRole('button', { name: 'Mais 10 páginas em Dom Casmurro' })); await u.click(screen.getByRole('button', { name: 'Mais 10 páginas em Dom Casmurro' }))
  expect(screen.getByText('1 de 12 no ano')).toBeInTheDocument()
})
it('notas: salva ao trocar de nota, sem apertar nada', async () => {
  const u = open('/notas')
  await u.click(screen.getByRole('button', { name: 'Nova nota' })); await u.type(screen.getByLabelText('Título da nota'), 'Compras'); await u.type(screen.getByLabelText('Texto da nota'), 'arroz')
  await u.click(screen.getByRole('button', { name: 'Nova nota' })); expect(screen.getByLabelText('Texto da nota')).toHaveValue('')
  await u.click(screen.getByRole('link', { name: /Compras/ })); expect(screen.getByLabelText('Texto da nota')).toHaveValue('arroz')
})
it('Dinheiro na demonstração explica que precisa da conta', () => { open('/dinheiro'); expect(screen.getByRole('heading', { name: 'O Dinheiro usa o Financeiro do Raiz' })).toBeInTheDocument() })
it('arquivos: pasta, envio, renomear, mover, favoritar, buscar e excluir', async () => {
  const u = open('/arquivos')
  const button = (name: string | RegExp) => screen.findByRole('button', { name })
  await screen.findByText(/Pasta vazia/)
  await u.click(await button('Nova pasta')); await u.type(screen.getByLabelText(/Nome da pasta/), 'Contratos'); await u.click(await button('Criar pasta'))
  await u.click(await screen.findByRole('link', { name: 'Abrir pasta Contratos' })); await screen.findByText(/Pasta vazia/)
  await u.upload(screen.getByTestId('upload'), [new File(['a'], 'aluguel.pdf', { type: 'application/pdf' }), new File(['b'], 'aluguel.pdf', { type: 'application/pdf' })])
  expect(await screen.findByText('2 arquivos enviados.')).toBeInTheDocument()
  // nome repetido não substitui
  await u.click(await button('Ações de aluguel (2).pdf')); await u.click(await button('Renomear'))
  const name = screen.getByLabelText('Novo nome'); await u.clear(name); await u.type(name, 'aluguel.pdf'); await u.click(await button('Renomear'))
  expect(screen.getByRole('alert')).toHaveTextContent('Já existe um item com esse nome')
  await u.clear(name); await u.type(name, 'recibo.pdf'); await u.click(await button('Renomear'))
  await u.click(await button('Ações de recibo.pdf')); await u.click(await button('Mover')); await u.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Meus arquivos' }))
  await waitFor(() => expect(screen.queryByText('recibo.pdf')).toBeNull())
  // pasta com conteúdo não é excluída
  await u.click(await button('Ações da pasta Contratos')); await u.click(await button('Excluir')); await u.click(await button('Confirmar exclusão'))
  expect(await screen.findByRole('alert')).toHaveTextContent('não está vazia'); await u.click(await button('Fechar'))
  await u.type(screen.getByRole('searchbox'), 'recibo{Enter}'); expect(await screen.findByRole('button', { name: 'Abrir recibo.pdf' })).toBeInTheDocument()
  await u.click(await button('Ações de recibo.pdf')); await u.click(await button('Favoritar')); await u.click(await button('Favoritos')); expect(await screen.findByRole('button', { name: 'Abrir recibo.pdf' })).toBeInTheDocument()
  await u.click(await button('Ações de recibo.pdf')); await u.click(await button('Excluir')); await u.click(await button('Confirmar exclusão'))
  expect(await screen.findByText(/Nenhum favorito ainda/)).toBeInTheDocument()
})
