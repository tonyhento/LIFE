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
  await u.click(screen.getByRole('button', { name: 'Novo' }))
  const d = screen.getByRole('dialog')
  await u.type(within(d).getByLabelText('Nome'), 'Treinar')
  for (const n of ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom']) await u.click(within(d).getByRole('button', { name: n }))
  await u.click(within(d).getByRole('button', { name: 'Salvar' }))
  expect(screen.getByText('0 de 1 hoje')).toBeInTheDocument()
  await u.click(screen.getAllByRole('link', { name: /Hoje/ })[0])
  await u.click(screen.getByRole('checkbox', { name: 'Concluir: Treinar' }))
  await u.click(screen.getAllByRole('link', { name: 'Hábitos' })[0])
  expect(screen.getByText('1 de 1 hoje')).toBeInTheDocument()
})
it('rotina exige dias; foco abre pelo nome e conclui', async () => {
  const u = open('/habitos')
  await u.click(screen.getByRole('button', { name: 'Novo' }))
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
