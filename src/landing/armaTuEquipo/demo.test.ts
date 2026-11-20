import { describe, expect, it } from 'vitest'
import { FORMS } from '../pizarra/engine'
import demoCss from './armaTuEquipo.css?raw'
import {
  CHIP_COMPACT_MAX_VIEWPORT,
  CHIP_PX,
  DEMO_TARGET,
  EXAMPLE_NAME,
  INITIAL,
  NAME_MAX,
  YOU,
  chipSize,
  minSlotDistance,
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

describe('SCRUM-117 AC-4 · fichas sin superponerse', () => {
  // Ancho real de la cancha medido en Chrome (landing de develop) por ancho de viewport.
  const FIELD_AT: Record<number, number> = { 320: 292, 360: 331, 390: 359, 1280: 736 }

  it.each([320, 360, 390, 1280])('a %i px, en fútbol y básquet, la distancia entre fichas es ≥ al lado de la ficha', (vw) => {
    const field = FIELD_AT[vw]
    for (const sport of ['futbol', 'basket'] as const) {
      expect(minSlotDistance(FORMS[sport], field), `${sport} ${vw}px`).toBeGreaterThanOrEqual(chipSize(field, vw))
    }
  })

  it('a 390 y 1280 px el tamaño de la ficha no cambia (32 y 52 px)', () => {
    expect(chipSize(FIELD_AT[390], 390)).toBe(32)
    expect(chipSize(FIELD_AT[1280], 1280)).toBe(52)
    expect(chipSize(FIELD_AT[360], 360)).toBe(32)
    expect(chipSize(FIELD_AT[320], 320)).toBe(CHIP_PX.compact)
  })

  it('el CSS usa los mismos valores que chipSize', () => {
    expect(demoCss).toMatch(/width: clamp\(32px, 8%, 52px\);/)
    const compact = new RegExp(
      `@media \\(max-width: ${CHIP_COMPACT_MAX_VIEWPORT}\\.98px\\) \\{\\s*\\.pz-demo__chip,\\s*\\.pz-demo__slot \\{\\s*width: ${CHIP_PX.compact}px;`,
    )
    expect(demoCss).toMatch(compact)
  })
})

