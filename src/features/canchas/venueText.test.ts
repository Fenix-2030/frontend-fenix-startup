import { describe, expect, it } from 'vitest'
import { emptyTitle, illustrationSport, resultText, sportsList, venueLabel } from './venueText'

describe('SCRUM-76 · textos del selector', () => {
  it('nombre accesible: nombre, comuna, deportes con "y", y "en tus comunas"', () => {
    expect(
      venueLabel({ name: 'Multicancha Villa Olímpica', comuna: { id: 'n', nombre: 'Ñuñoa' }, sports: ['futbol', 'basquetbol'], inTeamComunas: true }),
    ).toBe('Multicancha Villa Olímpica, Ñuñoa, Fútbol y Básquet, en tus comunas')
    expect(venueLabel({ name: 'X', comuna: null, sports: ['otro'] })).toBe('X, Comuna sin indicar, Otro')
    expect(sportsList(['futbol', 'basquetbol', 'otro'])).toBe('Fútbol, Básquet y Otro')
  })

  it('línea de resultado según el filtro de comuna', () => {
    expect(resultText({ total: 24, sport: 'futbol', comunaName: null, teamHasComunas: true })).toBe('24 canchas de fútbol · tus comunas primero')
    expect(resultText({ total: 1, sport: 'basquetbol', comunaName: 'Macul', teamHasComunas: true })).toBe('1 cancha de básquet en Macul')
    expect(resultText({ total: 3, sport: 'otro', comunaName: null, teamHasComunas: false })).toBe('3 canchas de otros deportes en todas las comunas')
  })

  it('vacío e ilustración', () => {
    expect(emptyTitle('basquetbol', 'Macul')).toBe('Aún no hay canchas de básquet en Macul')
    expect(emptyTitle('futbol', null)).toBe('Aún no hay canchas de fútbol')
    expect(illustrationSport({ sports: ['futbol', 'basquetbol'] }, 'basquetbol')).toBe('basquetbol')
    expect(illustrationSport({ sports: ['otro'] }, 'futbol')).toBe('otro')
  })
})
