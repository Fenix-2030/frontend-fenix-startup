import { describe, expect, it } from 'vitest'
import type { TeamSummary } from '../../services/teams'
import { mapsUrl, playPlan } from './detailPlan'

function team(sport: TeamSummary['sport'], id: string, myRole: TeamSummary['myRole'] = 'capitan'): TeamSummary {
  return { id, name: id, sport, logoUrl: null, memberCount: 5, myRole, createdAt: '', comunas: [] }
}

describe('SCRUM-118 · playPlan ("Jugar aquí" o "Arma tu equipo", SPEC §6 y §9)', () => {
  it('juega con el equipo que capitanea del deporte filtrado en el selector', () => {
    const teams = [team('futbol', 'f'), team('basquetbol', 'b')]
    expect(playPlan({ sports: ['futbol', 'basquetbol'] }, teams, 'basquetbol')).toEqual({ kind: 'play', teamId: 'b', sport: 'basquetbol' })
    expect(playPlan({ sports: ['futbol', 'basquetbol'] }, teams, null)).toEqual({ kind: 'play', teamId: 'f', sport: 'futbol' })
  })

  it('si no capitanea el deporte preferido, usa otro deporte de la cancha que sí capitanee', () => {
    expect(playPlan({ sports: ['futbol', 'basquetbol'] }, [team('basquetbol', 'b')], 'futbol')).toEqual({
      kind: 'play',
      teamId: 'b',
      sport: 'basquetbol',
    })
  })

  it('sin equipo capitaneado de un deporte de la cancha: "Arma tu equipo"', () => {
    expect(playPlan({ sports: ['futbol'] }, [], null)).toEqual({ kind: 'team', sport: 'futbol' })
    expect(playPlan({ sports: ['futbol'] }, [team('futbol', 'j', 'jugador')], 'futbol')).toEqual({ kind: 'team', sport: 'futbol' })
    expect(playPlan({ sports: ['otro'] }, [team('futbol', 'f')], 'futbol')).toEqual({ kind: 'team', sport: 'otro' })
  })

  it('equipos desconocidos (fallaron): "Jugar aquí" sin equipo preseleccionado', () => {
    expect(playPlan({ sports: ['futbol'] }, null, null)).toEqual({ kind: 'play', teamId: null, sport: 'futbol' })
  })
})

describe('SCRUM-118 · mapsUrl', () => {
  it('por coordenadas si existen; si no, por dirección, comuna y ciudad', () => {
    expect(mapsUrl({ lat: -33.4655, lng: -70.5982, address: 'X', city: 'Santiago', comuna: null })).toBe(
      'https://www.google.com/maps/search/?api=1&query=-33.4655,-70.5982',
    )
    expect(mapsUrl({ lat: null, lng: null, address: 'Av. Grecia 2450', city: 'Santiago', comuna: { id: 'n', nombre: 'Ñuñoa' } })).toBe(
      'https://www.google.com/maps/search/?api=1&query=Av.%20Grecia%202450%2C%20%C3%91u%C3%B1oa%2C%20Santiago',
    )
  })
})
