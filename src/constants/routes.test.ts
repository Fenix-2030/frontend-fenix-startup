import { describe, expect, it } from 'vitest'
import { NEW_MATCH_DAY_PARAM, NEW_MATCH_SLOT_PARAM, newMatchPath } from './routes'

describe('newMatchPath', () => {
  it('sin parámetros es la ruta limpia; equipo y cancha van en la query', () => {
    expect(newMatchPath()).toBe('/partidos/nuevo')
    expect(newMatchPath('team-1')).toBe('/partidos/nuevo?teamId=team-1')
    expect(newMatchPath(undefined, 'v-1')).toBe('/partidos/nuevo?venueId=v-1')
    expect(newMatchPath('team-1', 'v-1')).toBe('/partidos/nuevo?teamId=team-1&venueId=v-1')
  })

  it('SCRUM-234: día y franja con que el panel del capitán abre el flujo', () => {
    expect(NEW_MATCH_DAY_PARAM).toBe('dia')
    expect(NEW_MATCH_SLOT_PARAM).toBe('franja')
    expect(newMatchPath('team-1', undefined, { day: '2026-11-21', slot: 'noche' })).toBe(
      '/partidos/nuevo?teamId=team-1&dia=2026-11-21&franja=noche',
    )
    expect(newMatchPath('team-1', undefined, { day: '2026-11-21', slot: null })).toBe(
      '/partidos/nuevo?teamId=team-1&dia=2026-11-21',
    )
    // Sin día no se manda la franja sola.
    expect(newMatchPath('team-1', undefined, { day: '', slot: 'noche' })).toBe('/partidos/nuevo?teamId=team-1')
  })
})
