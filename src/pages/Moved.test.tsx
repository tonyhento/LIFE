import { afterEach, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { newAddress } from '../lib/env'
import { Moved } from './Moved'

afterEach(() => localStorage.clear())
it('só um https válido liga o aviso de mudança', () => {
  expect(newAddress('')).toBeNull(); expect(newAddress('javascript:alert(1)')).toBeNull(); expect(newAddress('http://x.com')).toBeNull()
  expect(newAddress('https://x.com:3200')).toBe('https://x.com:3200/')
})
it('leva ao endereço novo e avisa quando há mudança que não subiu', () => {
  const { unmount } = render(<Moved to="https://x.com/" />)
  expect(screen.getByRole('link', { name: 'Abrir o LIFE novo' })).toHaveAttribute('href', 'https://x.com/'); expect(screen.queryByRole('alert')).toBeNull()
  unmount(); localStorage.setItem('life:u1:op:1', '{}'); render(<Moved to="https://x.com/" />)
  expect(screen.getByRole('alert')).toHaveTextContent('1 mudança que não foi enviada')
})
