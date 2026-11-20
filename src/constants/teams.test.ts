import { describe, expect, it } from 'vitest'
import { teamSportLabel } from './teams'

describe('teamSportLabel (SCRUM-221): deporte con su formato', () => {
  it.each([
    ['f5', 'Fútbol 5'],
    ['f7', 'Fútbol 7'],
    ['f11', 'Fútbol 11'],
  ] as const)('fútbol con formato %s → "%s"', (format, label) => {
    expect(teamSportLabel({ sport: 'futbol', format })).toBe(label)
  })

  it.each([undefined, null, 'f9', 7])('fútbol con formato %j → "Fútbol"', (format) => {
    expect(teamSportLabel({ sport: 'futbol', format })).toBe('Fútbol')
  })

  it('sin la clave `format` (backend anterior) → solo el deporte', () => {
    expect(teamSportLabel({ sport: 'futbol' })).toBe('Fútbol')
    expect(teamSportLabel({ sport: 'otro' })).toBe('Otro')
  })

  it('el formato solo vale con fútbol: en otro deporte se ignora', () => {
    expect(teamSportLabel({ sport: 'basquetbol', format: 'f7' })).toBe('Básquetbol')
  })
})
