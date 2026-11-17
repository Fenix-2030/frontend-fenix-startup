import { describe, expect, it } from 'vitest'
import { ApiError, NETWORK_ERROR_MESSAGE } from '../../services/api'
import type { PostAttachedMatch } from '../../services/posts'
import { makeMatch, makeMatchDetail } from '../../test/matches-fixtures'
import { makePostMatch } from '../../test/posts-fixtures'
import { teamSummary } from '../../test/teams-fixtures'
import { challengeTeams, presetRematchFrom, rematchNotCaptainText } from '../desafios/lanzar'
import {
  PUBLISH_RESULT_ERRORS,
  headToHeadShort,
  isVersusMatch,
  moreText,
  pendingResults,
  playedLine,
  postResult,
  publishResultFailure,
  resultEyebrow,
  resultLoadMessage,
  resultSentence,
} from './resultado'
import { attachedResult } from './useResultToPublish'

const RESULT = {
  id: 'm-1',
  home: { teamId: 't-1', name: 'Halcones' },
  away: { teamId: 't-2', name: 'Leones' },
  result: { home: 3, away: 2 },
  playedAt: '2026-11-14T21:00:00.000Z',
  venueName: 'Cancha Ñuñoa',
}

describe('resultado del muro (SCRUM-199)', () => {
  it('postResult: la forma del contrato §4 completa; si falta algo, null', () => {
    expect(postResult(RESULT)).toEqual(RESULT)
    expect(postResult(null)).toBeNull()
    expect(postResult(undefined)).toBeNull()
    expect(postResult(makePostMatch())).toBeNull()
    const broken = (over: object) => postResult({ ...RESULT, ...over } as unknown as PostAttachedMatch)
    expect(broken({ id: 5 })).toBeNull()
    expect(broken({ home: { teamId: 't-1', name: '  ' } })).toBeNull()
    expect(broken({ away: null })).toBeNull()
    expect(broken({ result: null })).toBeNull()
    expect(broken({ result: { home: 3, away: 100 } })).toBeNull()
    expect(broken({ result: { home: -1, away: 0 } })).toBeNull()
    expect(broken({ playedAt: null, venueName: undefined })).toEqual({ ...RESULT, playedAt: '', venueName: '' })
    // Si el BE manda las dos formas juntas, gana el resultado.
    expect(postResult({ ...makePostMatch(), ...RESULT })).toEqual(RESULT)
    // Forma real del backend para un partido por jugar: los dos juegos de campos con `result: null`.
    const upcoming = { ...makePostMatch(), ...RESULT, result: null }
    expect(postResult(upcoming)).toBeNull()
    expect(isVersusMatch(upcoming)).toBe(true)
  })

  it('isVersusMatch: solo con estado, fecha, cancha y equipos', () => {
    expect(isVersusMatch(makePostMatch())).toBe(true)
    expect(isVersusMatch(RESULT)).toBe(false)
    expect(isVersusMatch(null)).toBe(false)
    expect(isVersusMatch({ ...makePostMatch(), venue: null } as never)).toBe(false)
  })

  it('textos: eyebrow, resumen, cara a cara corto, "se jugó" y "y N más"', () => {
    expect(resultEyebrow(RESULT.playedAt)).toBe('Resultado · sáb 14 nov')
    expect(resultEyebrow('')).toBe('Resultado')
    expect(resultSentence(RESULT)).toBe('Halcones 3, Leones 2')
    expect(headToHeadShort({ teamAWins: 3, teamBWins: 1, draws: 0, played: 4 })).toBe('cara a cara 3 a 1')
    expect(headToHeadShort({ teamAWins: 1, teamBWins: 1, draws: 1, played: 3 })).toBe('cara a cara 1 a 1 y 1 empate')
    expect(headToHeadShort({ teamAWins: 0, teamBWins: 0, draws: 2, played: 2 })).toBe('cara a cara 0 a 0 y 2 empates')
    expect(headToHeadShort({ teamAWins: 0, teamBWins: 0, draws: 0, played: 0 })).toBeNull()
    expect(playedLine('2026-11-14T23:00:00.000Z')).toBe('Se jugó el sábado 14 de noviembre, 20:00')
    expect(playedLine('nope')).toBe('Ya se jugó')
    expect(moreText(1)).toBe('y 1 más')
  })

  it('pendingResults: fechas inválidas van al final; sin pendientes, null', () => {
    const at = (id: string, startAt: string) =>
      makeMatch({ id, startAt, closure: { status: 'PENDING', myReport: null, rivalReport: null, result: null } })
    expect(pendingResults([at('bad', 'x'), at('ok', '2026-11-01T00:00:00.000Z')])).toEqual({
      first: { match: expect.objectContaining({ id: 'ok' }), status: 'PENDING' },
      more: 1,
    })
    expect(pendingResults([])).toBeNull()
  })

  it('publishResultFailure: códigos del contrato; el resto, null (camino general)', () => {
    expect(publishResultFailure(new ApiError('x', 422, [{ field: 'matchId', message: 'x', code: 'MATCH_NOT_PLAYED' }]))).toBe(
      PUBLISH_RESULT_ERRORS.notPlayed,
    )
    expect(publishResultFailure(new ApiError('x', 403))).toBe(PUBLISH_RESULT_ERRORS.forbidden)
    expect(publishResultFailure(new ApiError('x', 403, [{ field: 'matchId', message: 'x', code: 'NOT_MATCH_CAPTAIN' }]))).toBe(
      PUBLISH_RESULT_ERRORS.forbidden,
    )
    expect(publishResultFailure(new ApiError('Fuera', 403, [{ field: 'audience', message: 'x', code: 'NOT_IN_AUDIENCE' }]))).toBeNull()
    expect(publishResultFailure(new ApiError('x', 404))).toBe(PUBLISH_RESULT_ERRORS.notFound)
    expect(publishResultFailure(new ApiError('Ofensivo', 422, [{ field: 'body', message: 'x', code: 'OFFENSIVE_CONTENT' }]))).toBeNull()
    expect(publishResultFailure(new ApiError(NETWORK_ERROR_MESSAGE, 0, [], 'network'))).toBeNull()
    expect(publishResultFailure(new TypeError('x'))).toBeNull()
  })

  it('resultLoadMessage: 404 propio; otros, el mensaje del error o el genérico', () => {
    expect(resultLoadMessage(new ApiError('x', 404))).toBe(PUBLISH_RESULT_ERRORS.notFound)
    expect(resultLoadMessage(new ApiError(NETWORK_ERROR_MESSAGE, 0, [], 'network'))).toBe(NETWORK_ERROR_MESSAGE)
    expect(resultLoadMessage(new TypeError('x'))).toMatch(/Puedes publicar sin él/)
  })

  it('attachedResult: solo PLAYED con dos equipos; el destino es mi equipo (o ninguno)', () => {
    const played = { status: 'PLAYED', myReport: null, rivalReport: null, result: { home: 1, away: 0 } } as const
    const asRival = makeMatchDetail({
      closure: played,
      viewer: { isOwner: false, myTeamSide: 'rival', canAccept: false, canReject: false, canCancel: false },
    })
    expect(attachedResult(asRival)).toEqual({
      match: {
        id: 'm-1',
        home: { teamId: 'team-1', name: 'Halcones' },
        away: { teamId: 'team-2', name: 'Leones' },
        result: { home: 1, away: 0 },
        playedAt: asRival.startAt,
        venueName: 'Cancha Ñuñoa',
      },
      teamId: 'team-2',
    })
    expect(attachedResult(makeMatchDetail({ closure: played }))?.teamId).toBeNull()
    expect(attachedResult(makeMatchDetail({ closure: played, teams: [makeMatchDetail().teams[0]] }))).toBeNull()
    expect(attachedResult(makeMatchDetail({ closure: { ...played, status: 'NOT_PLAYED', result: null } }))).toBeNull()
    expect(attachedResult(makeMatchDetail())).toBeNull()
  })
})

describe('revancha desde el equipo que jugó (SCRUM-199, code-review de SCRUM-198)', () => {
  it('presetRematchFrom: solo con teamId y teamName de texto', () => {
    expect(presetRematchFrom({ rematchFrom: { teamId: 't-1', teamName: 'Halcones' } })).toEqual({ teamId: 't-1', teamName: 'Halcones' })
    expect(presetRematchFrom(null)).toBeNull()
    expect(presetRematchFrom({ rematchFrom: { teamId: 't-1' } })).toBeNull()
    expect(presetRematchFrom({ rematchFrom: 'x' })).toBeNull()
  })

  it('challengeTeams: sin revancha, todos; con revancha, solo el equipo que jugó', () => {
    const other = { ...teamSummary, id: 'team-9' }
    expect(challengeTeams([teamSummary, other], null)).toEqual([teamSummary, other])
    expect(challengeTeams([teamSummary, other], { teamId: 'team-9', teamName: 'X' })).toEqual([other])
    expect(challengeTeams([teamSummary], { teamId: 'team-3', teamName: 'X' })).toEqual([])
    expect(rematchNotCaptainText('Halcones')).toBe('La revancha se pide desde Halcones y solo su capitán puede lanzarla.')
  })
})
