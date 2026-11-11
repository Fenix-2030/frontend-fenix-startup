import { afterEach, describe, expect, it, vi } from 'vitest'
import { formatLongDay, formatMatchRange, formatShortDay, formatTimeRange } from './matchSchedule'

// Instantes UTC explícitos: el resultado no depende de la zona de la máquina que corre los tests.
// Octubre de 2026 en Chile es UTC−3 (horario de verano desde el 6-sep).
const CL = (isoWithoutZone: string) => new Date(`${isoWithoutZone}-03:00`).toISOString()

describe('matchSchedule', () => {
  it('formatea el rango es-CL en hora de Chile: "dom 25 oct · 18:00–19:30"', () => {
    expect(formatMatchRange(CL('2026-10-25T18:00'), CL('2026-10-25T19:30'))).toBe('dom 25 oct · 18:00–19:30')
  })

  it('si termina otro día (en Chile) muestra ambas fechas', () => {
    expect(formatMatchRange(CL('2026-10-25T23:00'), CL('2026-10-26T01:00'))).toBe(
      'dom 25 oct · 23:00 – lun 26 oct · 01:00',
    )
    expect(formatTimeRange(CL('2026-10-25T23:00'), CL('2026-10-26T01:00'))).toBe('23:00 – lun 26 oct · 01:00')
  })

  it('fechas inválidas → "—"', () => {
    expect(formatMatchRange('nope', CL('2026-10-25T18:00'))).toBe('—')
    expect(formatTimeRange('nope', 'nope')).toBe('—')
    expect(formatLongDay('nope')).toBe('—')
  })

  it('quita puntos de abreviatura ("sept." → "sept") y formatea el día largo', () => {
    expect(formatShortDay(new Date('2026-09-03T15:00:00.000Z'))).toBe('jue 3 sept')
    expect(formatLongDay(CL('2026-10-25T18:00'))).toBe('domingo, 25 de octubre de 2026')
    expect(formatTimeRange(CL('2026-10-25T18:00'), CL('2026-10-25T19:30'))).toBe('18:00–19:30')
  })
})

describe('SCRUM-127: horas siempre en America/Santiago, sea cual sea la zona del navegador', () => {
  // 30-nov 23:30 en Chile (UTC−3) = 1-dic 02:30 UTC.
  const START = '2026-12-01T02:30:00Z'
  const END = '2026-12-01T04:00:00Z' // 1-dic 01:00 en Chile

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.resetModules()
  })

  /** Simula un navegador en otra zona: cambia TZ del proceso y recarga los módulos (los Intl se crean al cargar). */
  function setTimeZone(timeZone: string) {
    vi.stubEnv('TZ', timeZone)
    vi.resetModules()
  }

  async function loadIn(timeZone: string) {
    setTimeZone(timeZone)
    return import('./matchSchedule')
  }

  it.each(['UTC', 'America/Santiago', 'Europe/Madrid'])('AC-1 con TZ=%s', async (timeZone) => {
    const m = await loadIn(timeZone)
    expect(m.formatTime(new Date(START))).toBe('23:30')
    expect(m.formatLongDay(START)).toBe('lunes, 30 de noviembre de 2026')
    expect(m.formatShortDay(new Date(START))).toBe('lun 30 nov')
    expect(m.formatTimeRange(START, END)).toBe('23:30 – mar 1 dic · 01:00')
    expect(m.formatMatchRange(START, END)).toBe('lun 30 nov · 23:30 – mar 1 dic · 01:00')
    // Mismo día en Chile aunque en UTC sean días distintos (21:00 → 22:30 del 30-nov en Chile).
    expect(m.formatTimeRange('2026-12-01T00:00:00Z', '2026-12-01T01:30:00Z')).toBe('21:00–22:30')
  })

  it('el cambio de TZ sí llega al proceso (si no, el test de arriba no probaría nada)', async () => {
    await loadIn('UTC')
    expect(new Date(START).getHours()).toBe(2)
    await loadIn('America/Santiago')
    expect(new Date(START).getHours()).toBe(23)
  })

  it('AC-2: el detalle de una cancelación tardía muestra la hora de Chile con TZ=UTC', async () => {
    setTimeZone('UTC')
    const { cancellationWhen } = await import('./matchCancellation')
    expect(cancellationWhen({ byTeamSide: 'rival', at: START, late: true })).toBe(
      'lunes, 30 de noviembre de 2026 · 23:30 h',
    )
    // El resumen de NewMatch (selector, matchSlots) y las cards/detalle (matchSchedule) dicen lo mismo.
    const { formatSantiagoRange } = await import('./matchSlots')
    const { formatMatchRange } = await import('./matchSchedule')
    expect(formatMatchRange(START, END)).toBe(formatSantiagoRange(new Date(START), new Date(END)))
  })

  it('el versus del detalle dice el mismo día que la hora (día y hora en Chile) con TZ=Asia/Tokyo', async () => {
    setTimeZone('Asia/Tokyo')
    const { versusDay, versusHour } = await import('../features/desafios/versusText')
    expect(versusDay(START)).toBe('lunes 30 de noviembre')
    expect(versusHour(START)).toBe('23:30')
  })
})
