import { describe, expect, it } from 'vitest'
import {
  DEMO_TARGET,
  EXAMPLE_NAME,
  INITIAL,
  NAME_MAX,
  YOU,
  demoReducer,
  initialsOf,
  isComplete,
  liveText,
  progressText,
} from './demo'

describe('SCRUM-72 · lógica de la demo "Arma tu equipo"', () => {
  it('initialsOf: dos palabras con sentido, sin artículos; una palabra → dos letras; vacío → TE', () => {
    expect(initialsOf('Halcones del Barrio')).toBe('HB')
    expect(initialsOf('  los   pumas  de la villa ')).toBe('PV')
    expect(initialsOf('Ñandúes')).toBe('ÑA')
    expect(initialsOf('')).toBe('TE')
    expect(initialsOf('de la')).toBe('TE')
  })

  it('initialsOf con Unicode: NFD, emojis y banderas fuera, "ß" no alarga el escudo', () => {
    expect(initialsOf('E\u0301quipo Rojo')).toBe('ÉR')
    expect(initialsOf('🇨🇱 Pumas')).toBe('PU')
    expect(initialsOf('⚽ Los Tigres 🔥')).toBe('TI')
    expect(initialsOf('ßx')).toBe('SS')
    expect(initialsOf('11 de Septiembre')).toBe('1S')
    for (const n of ['🇨🇱', '¡!', '— —']) expect(initialsOf(n)).toBe('TE')
  })

  it('liveText no incluye el nombre y anuncia el hito', () => {
    expect(liveText(1, 'futbol')).toBe('Fútbol: 1 jugador. Te faltan 4 para jugar 5 vs 5.')
    expect(liveText(5, 'basket')).toBe('¡Ya tienen equipo! Básquet, 5 jugadores.')
  })

  it('empieza contigo como única ficha y suma de a uno hasta el hito, sin pasarse', () => {
    let s = INITIAL
    expect(s.players).toEqual([YOU])
    for (let i = 1; i < DEMO_TARGET; i++) s = demoReducer(s, { type: 'add' })
    expect(s.players).toHaveLength(DEMO_TARGET)
    expect(isComplete(s)).toBe(true)
    expect(demoReducer(s, { type: 'add' })).toBe(s)
  })

  it('el nombre se corta al máximo y cualquier gesto marca el inicio', () => {
    const s = demoReducer(INITIAL, { type: 'name', value: 'x'.repeat(NAME_MAX + 10) })
    expect(s.name).toHaveLength(NAME_MAX)
    expect(s.started).toBe(true)
    expect(demoReducer(INITIAL, { type: 'sport', value: 'basket' })).toMatchObject({ sport: 'basket', started: true })
  })

  it('"Completar con ejemplo" llena el plantel y pone un nombre solo si no había', () => {
    expect(demoReducer(INITIAL, { type: 'example' })).toMatchObject({ name: EXAMPLE_NAME })
    const own = demoReducer({ ...INITIAL, name: 'Los Pumas' }, { type: 'example' })
    expect(own.name).toBe('Los Pumas')
    expect(isComplete(own)).toBe(true)
  })

  it('reset vuelve al inicio sin olvidar que la demo ya empezó (no se re-mide)', () => {
    const done = demoReducer(INITIAL, { type: 'example' })
    expect(demoReducer(done, { type: 'reset' })).toEqual({ ...INITIAL, started: true })
  })

  it('progressText es un hito (5 vs 5), nunca un cupo "n/5"', () => {
    expect(progressText(1)).toBe('Te faltan 4 para jugar 5 vs 5')
    expect(progressText(4)).toBe('Te falta 1 para jugar 5 vs 5')
    expect(progressText(5)).toBe('¡Ya tienen equipo para jugar 5 vs 5!')
    for (let n = 1; n <= 5; n++) expect(progressText(n)).not.toMatch(/\d\/\d/)
  })
})

describe('SCRUM-72 · slotPosition', () => {
  it('comprime la formación hacia el propio arco: ningún puesto bajo el escudo central (40–60 %)', async () => {
    const { FORMS } = await import('../pizarra/engine')
    const { slotPosition } = await import('./demo')
    for (const sport of ['futbol', 'basket'] as const) {
      for (const slot of FORMS[sport]) {
        const left = parseFloat(slotPosition(slot).left)
        expect(left).toBeLessThan(40)
      }
    }
    expect(slotPosition([500, 300])).toEqual({ left: '40%', top: '50%' })
  })
})
