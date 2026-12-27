import { describe, expect, it } from 'vitest'
import { maskTime, parseTime, sleepMinutes } from './sleep'

describe('sono por horário', () => {
  it('lê o que a pessoa digita', () => {
    expect(parseTime('23:00')).toBe('23:00')
    expect(parseTime('0705')).toBe('07:05')
    expect(parseTime('2h30')).toBe('02:30')
    for (const bad of ['', '7', '25:00', '12:60', '123456']) expect(parseTime(bad), bad).toBeNull()
  })
  it('põe os dois pontos enquanto digita', () => {
    expect(maskTime('2')).toBe('2'); expect(maskTime('23')).toBe('23'); expect(maskTime('230')).toBe('23:0'); expect(maskTime('2300')).toBe('23:00'); expect(maskTime('23:0:0')).toBe('23:00')
  })
  it('conta as horas cruzando a meia-noite', () => {
    expect(sleepMinutes('02:00', '08:00')).toBe(360)
    expect(sleepMinutes('23:00', '06:30')).toBe(450)
    expect(sleepMinutes('00:00', '00:00')).toBe(0)
  })
})
