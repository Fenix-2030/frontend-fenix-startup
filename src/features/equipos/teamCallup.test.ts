import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fetchMyCallup, parseCallup, responseText } from './teamCallup'

const callup = {
  teamId: 'team-1',
  teamName: 'Halcones',
  canEdit: false,
  closed: false,
  players: [],
  counts: { titulares: 7, banca: 2, voy: 4, noPuedo: 1, sinResponder: 4 },
  mine: { role: 'titular', response: 'voy' },
  notConvened: null,
}

describe('parseCallup', () => {
  it('lee mine, closed y conteos (con o sin envelope)', () => {
    const expected = { closed: false, mine: { role: 'titular', response: 'voy' }, counts: { voy: 4, convened: 9 } }
    expect(parseCallup({ status: 'success', data: callup })).toEqual(expected)
    expect(parseCallup(callup)).toEqual(expected)
  })

  it('mine null = no convocado', () => {
    expect(parseCallup({ ...callup, mine: null })?.mine).toBeNull()
  })

  it('forma inesperada → null', () => {
    expect(parseCallup(null)).toBeNull()
    expect(parseCallup({ ...callup, closed: 'no' })).toBeNull()
    expect(parseCallup({ ...callup, counts: { voy: 1 } })).toBeNull()
    expect(parseCallup({ ...callup, mine: { role: 'arquero', response: null } })).toBeNull()
    expect(parseCallup({ ...callup, mine: { role: 'banca', response: 'quizas' } })).toBeNull()
    expect(parseCallup({ ...callup, mine: 'x' })).toBeNull()
  })
})

describe('responseText', () => {
  it('textos de respuesta', () => {
    expect(responseText('voy')).toBe('Confirmaste que vas')
    expect(responseText('no_puedo')).toBe('Avisaste que no puedes')
    expect(responseText(null)).toBe('Aún no respondes')
  })
})

describe('fetchMyCallup', () => {
  beforeEach(() => {
    vi.stubEnv('VITE_API_URL', 'http://api.test')
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
  })

  it('GET /api/matches/:matchId/callup?teamId= (teamId siempre, por si es miembro de los dos)', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ status: 'success', data: callup }), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    await expect(fetchMyCallup('tok', 'm-1', 'team-1')).resolves.toMatchObject({ mine: { role: 'titular' } })
    expect(fetchMock.mock.calls[0][0]).toBe('http://api.test/api/matches/m-1/callup?teamId=team-1')
  })
})
