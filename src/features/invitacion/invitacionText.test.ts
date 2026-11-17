import { describe, expect, it } from 'vitest'
import {
  displayUrl,
  expiryText,
  joinedWhen,
  nextMatchLine,
  plantelLabel,
  plantelSummary,
  shareText,
  sportLabel,
  unavailableCopy,
  whatsappUrl,
} from './invitacionText'

// Lunes 16 de noviembre de 2026, 18:00 en Chile (UTC−3).
const NOW = Date.UTC(2026, 10, 16, 21, 0)
const DAY = 24 * 60 * 60_000

describe('textos de la invitación por enlace (SCRUM-194)', () => {
  it('displayUrl quita el protocolo', () => {
    expect(displayUrl('https://fenix.app/i/HB-7K2M')).toBe('fenix.app/i/HB-7K2M')
    expect(displayUrl('HTTP://localhost:5173/i/x')).toBe('localhost:5173/i/x')
    expect(displayUrl('fenix.app/i/x')).toBe('fenix.app/i/x')
  })

  it('whatsappUrl arma wa.me con el texto prearmado y la URL codificados', () => {
    const url = whatsappUrl('Halcones del Barrio', 'https://fenix.app/i/HB-7K2M')
    expect(url.startsWith('https://wa.me/?text=')).toBe(true)
    expect(decodeURIComponent(url.slice('https://wa.me/?text='.length))).toBe(
      `${shareText('Halcones del Barrio')} https://fenix.app/i/HB-7K2M`,
    )
    expect(shareText('Halcones del Barrio')).toContain('Halcones del Barrio')
  })

  it.each([
    [5, 3, '5 de 8 · quedan 3 cupos'],
    [7, 1, '7 de 8 · queda 1 cupo'],
    [8, 0, '8 de 8 · equipo completo'],
    [5, null, '5 jugadores'],
    [1, null, '1 jugador'],
  ])('plantelSummary(%s, %s) = %s', (members, slots, expected) => {
    expect(plantelSummary(members, slots)).toBe(expected)
  })

  it('plantelLabel: con tope "5 de 8"; sin tope, solo los jugadores', () => {
    expect(plantelLabel(5, 8)).toBe('5 de 8')
    expect(plantelLabel(5, null)).toBe('5 jugadores')
    expect(plantelLabel(1, null)).toBe('1 jugador')
  })

  it.each([
    [7 * DAY, 3, 'Vence en 7 días o cuando se llenen los 3 cupos.'],
    [6 * DAY + 1, 1, 'Vence en 7 días o cuando se llene el último cupo.'],
    [2 * DAY, null, 'Vence en 2 días.'],
    [2 * DAY, 0, 'Vence en 2 días.'],
    [3 * 60 * 60_000, null, 'Vence en menos de un día.'],
    [0, 3, 'Este enlace ya venció. Anúlalo para crear uno nuevo.'],
  ])('expiryText a %s ms con %s cupos', (left, slots, expected) => {
    expect(expiryText(new Date(NOW + left).toISOString(), slots, NOW)).toBe(expected)
  })

  it('expiryText con fecha inválida no muestra nada', () => {
    expect(expiryText('no-es-fecha', 3, NOW)).toBe('')
  })

  it('joinedWhen: hoy con hora de Chile, ayer y fecha corta', () => {
    expect(joinedWhen('2026-11-16T19:20:00.000Z', NOW)).toBe('hoy, 16:20')
    expect(joinedWhen('2026-11-15T15:00:00.000Z', NOW)).toBe('ayer')
    expect(joinedWhen('2026-11-10T15:00:00.000Z', NOW)).toBe('mar 10 nov')
    expect(joinedWhen('no-es-fecha', NOW)).toBe('')
  })

  it('nextMatchLine: rival, día largo y hora de Chile', () => {
    const match = { rivalName: 'Deportivo Ñuñoa', startAt: '2026-11-21T23:00:00.000Z', venueName: 'Sintética' }
    expect(nextMatchLine(match)).toBe('vs Deportivo Ñuñoa · sábado 21, 20:00')
    expect(nextMatchLine({ ...match, startAt: 'x' })).toBe('vs Deportivo Ñuñoa')
  })

  it('sportLabel usa la etiqueta conocida o deja el valor del BE', () => {
    expect(sportLabel('futbol')).toBe('Fútbol')
    expect(sportLabel('Fútbol 7')).toBe('Fútbol 7')
  })

  it('unavailableCopy: sello y explicación por motivo', () => {
    expect(unavailableCopy('expired').stamp).toBe('Enlace vencido')
    expect(unavailableCopy('revoked').stamp).toBe('Enlace anulado')
    expect(unavailableCopy('team_full').stamp).toBe('Equipo completo')
    expect(unavailableCopy('not_found').stamp).toBe('Enlace no válido')
    expect(unavailableCopy('gone')).toEqual({
      stamp: 'Enlace vencido',
      text: 'El enlace venció o el equipo ya completó sus cupos. Pídele uno nuevo a quien te invitó.',
    })
  })
})
