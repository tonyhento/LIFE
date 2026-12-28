import { render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { ErrorBoundary } from './ErrorBoundary'

it('erro numa tela mostra aviso e saída, em vez de ficar em branco', () => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
  const Broken = () => { throw new Error('falhou aqui') }
  render(<ErrorBoundary><Broken /></ErrorBoundary>)
  expect(screen.getByRole('alert')).toHaveTextContent('falhou aqui')
  expect(screen.getByRole('button', { name: 'Recarregar' })).toBeInTheDocument()
})
