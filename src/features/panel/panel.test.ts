import { describe, expect, it } from 'vitest'
import { makeTeamAvailability } from '../../test/availability-fixtures'
import { makeMatch } from '../../test/matches-fixtures'
import {
  BAR_MAX_PX,
  BAR_MIN_PX,
  PANEL_DAYS,
  balanceText,
  barHeight,
  barTone,
  bestDay,
  bestSlotOf,
  challengerNames,
  countAt,
  daysSincePlayed,
  launchLabelFor,
  needLine,
  panelTitle,
  pendingLabel,
  playersNeeded,
  receivedLine,
  weekAhead,
  weekdayOf,
} from './panel'
import type { PanelDay } from './panel'

/** Viernes 20-11-2026, 12:00 en Chile. */
const NOW = new Date('2026-11-20T15:00:00.000Z')

function day(overrides: Partial<PanelDay> = {}): PanelDay {
  return { dayKey: '2026-11-21', day: 6, short: 'Sáb', name: 'sábado', count: 9, slot: 'noche', ...overrides }
}

describe('panel del capitán · lógica (SCRUM-234)', () => {
  describe('weekdayOf', () => {
    it('lunes = 1 … domingo = 7, como el contrato de disponibilidad', () => {
      expect(weekdayOf('2026-11-23')).toBe(1)
      expect(weekdayOf('2026-11-21')).toBe(6)
      expect(weekdayOf('2026-11-22')).toBe(7)
    })

    it('una fecha mal formada no tiene día', () => {
      expect(weekdayOf('21-11-2026')).toBeNull()
      expect(weekdayOf('')).toBeNull()
    })
  })

  describe('bestSlotOf / countAt', () => {
    const availability = makeTeamAvailability({ '6-manana': 4, '6-tarde': 9, '6-noche': 9, '2-tarde': 3 })

    it('la franja con más gente; ante empate, la más tarde', () => {
      expect(bestSlotOf(availability, 6)).toEqual({ count: 9, slot: 'noche' })
      expect(bestSlotOf(availability, 2)).toEqual({ count: 3, slot: 'tarde' })
    })

    it('un día en que nadie puede no tiene franja', () => {
      expect(bestSlotOf(availability, 1)).toEqual({ count: 0, slot: null })
    })

    it('countAt lee una casilla concreta y vale 0 si falta', () => {
      expect(countAt(availability, 6, 'manana')).toBe(4)
      expect(countAt({ ...availability, slots: [] }, 6, 'manana')).toBe(0)
    })
  })

  describe('weekAhead / bestDay', () => {
    it('los 7 días que vienen, desde mañana en Chile, con nombre en minúscula', () => {
      const days = weekAhead(makeTeamAvailability({ '6-noche': 9, '3-tarde': 5 }), NOW)
      expect(days).toHaveLength(PANEL_DAYS)
      expect(days.map((item) => item.short)).toEqual(['Sáb', 'Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie'])
      expect(days[0]).toEqual({ dayKey: '2026-11-21', day: 6, short: 'Sáb', name: 'sábado', count: 9, slot: 'noche' })
      expect(days[4]).toMatchObject({ dayKey: '2026-11-25', name: 'miércoles', count: 5, slot: 'tarde' })
      expect(days[6].dayKey).toBe('2026-11-27')
    })

    it('"mañana" se calcula con la fecha de Chile, no con la UTC', () => {
      // 01:00 UTC del sábado 21 todavía es viernes 20 (22:00) en Chile.
      const days = weekAhead(makeTeamAvailability(), new Date('2026-11-21T01:00:00.000Z'))
      expect(days[0].dayKey).toBe('2026-11-21')
    })

    it('el mejor día es el de más gente; ante empate, el más cercano', () => {
      const days = weekAhead(makeTeamAvailability({ '7-noche': 8, '2-noche': 8, '6-tarde': 3 }), NOW)
      expect(bestDay(days)).toMatchObject({ name: 'domingo', count: 8 })
    })

    it('si nadie puede ningún día no hay mejor día', () => {
      expect(bestDay(weekAhead(makeTeamAvailability(), NOW))).toBeNull()
      expect(bestDay([])).toBeNull()
    })
  })

  describe('playersNeeded', () => {
    it('jugadores por lado del formato de fútbol', () => {
      expect(playersNeeded({ sport: 'futbol', format: 'f5' })).toBe(5)
      expect(playersNeeded({ sport: 'futbol', format: 'f7' })).toBe(7)
      expect(playersNeeded({ sport: 'futbol', format: 'f11' })).toBe(11)
    })

    it('sin formato, con un token desconocido o en otro deporte no hay cifra', () => {
      expect(playersNeeded({ sport: 'futbol' })).toBeNull()
      expect(playersNeeded({ sport: 'futbol', format: 'f9' })).toBeNull()
      expect(playersNeeded({ sport: 'basquetbol', format: 'f7' })).toBeNull()
    })
  })

  describe('balanceText / needLine', () => {
    it.each([
      [9, 7, 'te sobran 2'],
      [8, 7, 'te sobra 1'],
      [7, 7, 'justo'],
      [6, 7, 'falta 1'],
      [4, 7, 'faltan 3'],
    ])('%i disponibles para %i → "%s"', (count, needed, text) => {
      expect(balanceText(count, needed)).toBe(text)
    })

    it('con gente de sobra habla de la banca', () => {
      expect(needLine('Fútbol 7', 7, day())).toBe('Para fútbol 7 necesitas 7. El sábado te sobran 2 para la banca.')
    })

    it('justo y con falta', () => {
      expect(needLine('Fútbol 7', 7, day({ count: 7 }))).toBe('Para fútbol 7 necesitas 7. El sábado llegas justo, sin banca.')
      expect(needLine('Fútbol 7', 7, day({ count: 5 }))).toBe('Para fútbol 7 necesitas 7. El sábado te faltan 2.')
      expect(needLine('Fútbol 7', 7, day({ count: 6 }))).toBe('Para fútbol 7 necesitas 7. El sábado te falta 1.')
    })

    it('sin formato o sin mejor día no hay frase (no se inventa la cifra)', () => {
      expect(needLine(null, null, day())).toBeNull()
      expect(needLine('Fútbol 7', 7, null)).toBeNull()
    })
  })

  describe('panelTitle', () => {
    it('nadie marcó sus días', () => {
      expect(panelTitle({ answered: 0, best: null, needed: 7, hasNextMatch: false })).toEqual({
        lead: 'Arma el partido con datos.',
        accent: 'Falta que marquen sus días.',
      })
      expect(panelTitle({ answered: 3, best: null, needed: 7, hasNextMatch: false }).lead).toBe(
        'Arma el partido con datos.',
      )
    })

    it('no alcanza para el formato', () => {
      expect(panelTitle({ answered: 6, best: day({ count: 5 }), needed: 7, hasNextMatch: false })).toEqual({
        lead: 'Todavía no alcanza.',
        accent: 'Faltan 2 para el sábado.',
      })
      expect(panelTitle({ answered: 6, best: day({ count: 6 }), needed: 7, hasNextMatch: true }).accent).toBe(
        'Falta 1 para el sábado.',
      )
    })

    it('alcanza y no hay partido: falta el rival', () => {
      expect(panelTitle({ answered: 9, best: day(), needed: 7, hasNextMatch: false })).toEqual({
        lead: 'Tienes gente para jugar.',
        accent: 'Falta el rival.',
      })
      // Sin formato no se sabe si alcanza: no se afirma que falte gente.
      expect(panelTitle({ answered: 2, best: day({ count: 2 }), needed: null, hasNextMatch: false }).accent).toBe(
        'Falta el rival.',
      )
    })

    it('alcanza y ya hay partido agendado', () => {
      expect(panelTitle({ answered: 9, best: day(), needed: 7, hasNextMatch: true })).toEqual({
        lead: 'Partido agendado.',
        accent: 'Que no falte nadie.',
      })
    })
  })

  describe('daysSincePlayed', () => {
    const played = (endAt: string, teamId = 'team-1') =>
      makeMatch({
        status: 'confirmado',
        endAt,
        teams: [
          { id: teamId, name: 'Halcones', sport: 'futbol', logoUrl: null, side: 'proponente' },
          { id: 'team-9', name: 'Leones', sport: 'futbol', logoUrl: null, side: 'rival' },
        ],
        closure: { status: 'PLAYED', myReport: null, rivalReport: null, result: { home: 2, away: 1 } },
      })

    it('días desde el último partido jugado del equipo', () => {
      const matches = [played('2026-10-20T23:00:00.000Z'), played('2026-11-02T15:00:00.000Z')]
      expect(daysSincePlayed(matches, 'team-1', NOW)).toBe(18)
    })

    it('no cuenta partidos sin cierre, de otro equipo, futuros o con fecha rota', () => {
      const matches = [
        makeMatch({ status: 'confirmado', endAt: '2026-11-10T15:00:00.000Z' }),
        played('2026-11-10T15:00:00.000Z', 'team-7'),
        played('2026-12-01T15:00:00.000Z'),
        played('no-es-fecha'),
      ]
      expect(daysSincePlayed(matches, 'team-1', NOW)).toBeNull()
      expect(daysSincePlayed([], 'team-1', NOW)).toBeNull()
    })
  })

  describe('desafíos recibidos', () => {
    it('challengerNames: el lado proponente, sin repetir', () => {
      const from = (name: string) =>
        makeMatch({
          teams: [
            { id: `t-${name}`, name, sport: 'futbol', logoUrl: null, side: 'proponente' },
            { id: 'team-1', name: 'Halcones', sport: 'futbol', logoUrl: null, side: 'rival' },
          ],
        })
      expect(challengerNames([from('Atlético Dávila'), from('Villa Sur FC'), from('Atlético Dávila')])).toEqual([
        'Atlético Dávila',
        'Villa Sur FC',
      ])
      expect(challengerNames([makeMatch({ teams: [] })])).toEqual([])
    })

    it.each([
      [[], 0, 'Nadie espera tu respuesta.'],
      [[], 1, '1 desafío espera tu respuesta'],
      [[], 4, '4 desafíos esperan tu respuesta'],
      [['Atlético Dávila'], 1, 'Atlético Dávila espera tu respuesta'],
      [['Atlético Dávila'], 3, 'Atlético Dávila y 2 más esperan tu respuesta'],
      [['Atlético Dávila', 'Villa Sur FC'], 2, 'Atlético Dávila y Villa Sur FC esperan tu respuesta'],
      [['A', 'B', 'C'], 3, 'A, B y C esperan tu respuesta'],
      [['A', 'B', 'C'], 5, 'A, B y 3 más esperan tu respuesta'],
    ])('receivedLine(%j, %i) → "%s"', (names, total, text) => {
      expect(receivedLine(names, total)).toBe(text)
    })

    it('pendingLabel concuerda en número', () => {
      expect(pendingLabel(1)).toBe('desafío por responder')
      expect(pendingLabel(0)).toBe('desafíos por responder')
      expect(pendingLabel(2)).toBe('desafíos por responder')
    })
  })

  describe('barras', () => {
    it('alto proporcional al plantel, con mínimo visible y tope', () => {
      expect(barHeight(12, 12)).toBe(BAR_MAX_PX)
      expect(barHeight(6, 12)).toBe(BAR_MAX_PX / 2)
      expect(barHeight(0, 12)).toBe(BAR_MIN_PX)
      expect(barHeight(3, 0)).toBe(BAR_MIN_PX)
      expect(barHeight(20, 12)).toBe(BAR_MAX_PX)
      expect(barHeight(1, 100)).toBe(BAR_MIN_PX)
    })

    it('tono: el mejor día, los que alcanzan y los que no', () => {
      const best = day()
      expect(barTone(best, best, 7)).toBe('mejor')
      expect(barTone(day({ dayKey: '2026-11-22', count: 7 }), best, 7)).toBe('alcanza')
      expect(barTone(day({ dayKey: '2026-11-23', count: 5 }), best, 7)).toBe('falta')
      expect(barTone(day({ dayKey: '2026-11-23', count: 0 }), best, null)).toBe('falta')
      // Sin formato, cualquier día con gente "alcanza": no se afirma que falte.
      expect(barTone(day({ dayKey: '2026-11-23', count: 2 }), best, null)).toBe('alcanza')
    })
  })

  it('launchLabelFor: con el mejor día lo nombra', () => {
    expect(launchLabelFor(null)).toBe('Lanzar desafío')
    expect(launchLabelFor('sábado')).toBe('Lanzar desafío para el sábado')
  })
})
