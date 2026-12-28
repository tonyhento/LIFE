import { expect, it } from 'vitest'
import { centsToInput, parseMoney } from '../raiz/financeiro/domain/money'
import { finishMoney, typeMoney } from './moneyText'
import { readNumber } from './number'

/** Digita tecla por tecla no fim do campo, como numa tela de celular. */
const type = (keys: string, from = '') => [...keys].reduce((t, k) => typeMoney(k === '<' ? t.slice(0, -1) : t + k, t), from)

it('põe o ponto ao digitar e a vírgula ao sair', () => {
  expect(type('1500')).toBe('1.500'); expect(finishMoney(type('1500'))).toBe('1.500,00'); expect(type('1234567,8')).toBe('1.234.567,8'); expect(finishMoney('1.234.567,8')).toBe('1.234.567,80')
  expect(type('2.328,54')).toBe('2.328,54'); expect(finishMoney(type('45.90'))).toBe('45,90'); expect(type(',5')).toBe('0,5'); expect(type('12,345')).toBe('12,34'); expect(finishMoney('')).toBe(''); expect(finishMoney('-')).toBe('')
  expect(type('-10,5')).toBe('-10,5'); expect(type('007')).toBe('7'); expect(type('abc12')).toBe('12')
})
it('ponto digitado: milhar ou centavos, conforme o que vem depois', () => {
  expect(type('2.328')).toBe('2.328'); expect(type('1.234.567,89')).toBe('1.234.567,89'); expect(finishMoney(type('2.'))).toBe('2,00'); expect(finishMoney(type('2.3'))).toBe('2,30'); expect(finishMoney(type('1234.5'))).toBe('1.234,50')
  expect(type('2.32<')).toBe('2.3'); expect(type('2.3<<')).toBe('2'); expect(type('45.9<<<<')).toBe('')
  // o que está na tela vale o mesmo antes e depois de sair do campo
  for (const k of ['2.328,54', '45.90', '45.9', '1500', '1.500', '12,5', '1234567']) expect(parseMoney(type(k))).toBe(parseMoney(finishMoney(type(k))))
})
it('apagar não muda a ordem de grandeza', () => {
  expect(type('<', '1.234')).toBe('123'); expect(type('<<<', '1.234,56')).toBe('1.234'); expect(type('<', '12')).toBe('1')
  expect(typeMoney('1.23456', '1.234,56')).toBe('1.234,56') // só a vírgula apagada, no meio
  expect(typeMoney('12.34', '12.345')).toBe('1.234')
})
it('entende valor colado', () => {
  expect(typeMoney('1234.56')).toBe('1.234,56'); expect(typeMoney('1,234.56')).toBe('1.234,56'); expect(typeMoney('R$ 1.234,56')).toBe('1.234,56'); expect(typeMoney('5000')).toBe('5.000')
})
it('o que aparece é o que é gravado', () => {
  for (const c of [0, 5, 2000, 123456, 100000000, -8579]) { expect(parseMoney(centsToInput(c)) ?? 0).toBe(c); expect(typeMoney(centsToInput(c))).toBe(centsToInput(c)) }
  expect(centsToInput(123456)).toBe('1.234,56'); expect(parseMoney('1.500')).toBe(150000); expect(readNumber('5.000,00')).toBe(5000); expect(readNumber('5.000')).toBe(5000)
})
