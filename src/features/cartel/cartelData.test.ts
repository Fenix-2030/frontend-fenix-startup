import { describe, expect, it } from 'vitest'
import { makeMatchDetail } from '../../test/matches-fixtures'
import { cartelAlt, cartelData, cartelFileName, cartelLandingUrl, cartelShareText } from './cartelData'
import type { MatchViewer } from '../../services/matches'

const MEMBER: MatchViewer = { isOwner: false, myTeamSide: 'rival', canAccept: false, canReject: false, canCancel: false }

function confirmedData() {
  const data = cartelData(makeMatchDetail({ status: 'confirmado', viewer: MEMBER }))
  if (data === null) {
    throw new Error('se esperaba cartel')
  }
  return data
}

describe('cartelData (SCRUM-81)', () => {
  it('AC-1: un confirmado visto por un miembro trae equipos, cancha, comuna (SCRUM-123), día y hora', () => {
    const data = cartelData(
      makeMatchDetail({
        status: 'confirmado',
        viewer: MEMBER,
        venue: { id: 'v-1', name: 'Cancha Ñuñoa', address: 'Av. Grecia 2001', city: 'Santiago', comuna: { id: 'nunoa', nombre: 'Ñuñoa' } },
      }),
    )
    expect(data).toEqual({
      proponente: { name: 'Halcones', logoUrl: null },
      rival: { name: 'Leones', logoUrl: null },
      venue: 'Cancha Ñuñoa',
      comuna: 'Ñuñoa',
      day: 'sábado 26 de octubre',
      hour: '18:00',
    })
  })

  it('sin comuna (cancha antigua) usa la ciudad', () => {
    expect(cartelData(makeMatchDetail({ status: 'confirmado', viewer: MEMBER }))?.comuna).toBe('Santiago')
  })

  it('AC-2: no lleva ids, direcciones ni el nombre del organizador', () => {
    const serialized = JSON.stringify(confirmedData())
    for (const leak of ['m-1', 'team-1', 'team-2', 'v-1', 'usr-1', 'Av. Grecia', 'Ana']) {
      expect(serialized).not.toContain(leak)
    }
  })

  it.each([
    ['propuesto', MEMBER],
    ['cancelado', MEMBER],
    ['confirmado', { ...MEMBER, myTeamSide: null }],
  ] as const)('sin cartel: estado %s / visor sin equipo', (status, viewer) => {
    expect(cartelData(makeMatchDetail({ status, viewer }))).toBeNull()
  })

  it('sin cartel si al partido le falta el rival', () => {
    const match = makeMatchDetail({ status: 'confirmado', viewer: MEMBER })
    expect(cartelData({ ...match, teams: [match.teams[0]] })).toBeNull()
  })

  it('AC-5: alt con los mismos datos del cartel', () => {
    expect(cartelAlt(confirmedData())).toBe(
      'Cartel del partido: Halcones contra Leones, en Cancha Ñuñoa, Santiago, sábado 26 de octubre a las 18:00. Fénix.',
    )
  })

  it('AC-2: el texto compartido enlaza a la landing con utm_source=cartel y no a la URL del partido', () => {
    const share = cartelShareText(confirmedData(), 'https://fenix.example')
    expect(cartelLandingUrl('https://fenix.example')).toBe('https://fenix.example/?utm_source=cartel')
    expect(share.title).toBe('Halcones vs Leones')
    expect(share.text).toBe(
      '¡Se juega! Halcones vs Leones, sábado 26 de octubre a las 18:00. Arma tu partido en Fénix: https://fenix.example/?utm_source=cartel',
    )
    expect(share.text).not.toContain('/partidos')
    expect(share.text).not.toContain('m-1')
  })

  it('nombres de archivo por formato, sin ids', () => {
    expect(cartelFileName('post')).toBe('cartel-fenix-1080x1350.png')
    expect(cartelFileName('story')).toBe('cartel-fenix-1080x1920.png')
  })
})
