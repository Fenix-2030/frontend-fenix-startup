import { describe, expect, it, vi } from 'vitest'
import { ApiError, NETWORK_ERROR_MESSAGE } from '../../services/api'
import type { MatchClosure } from '../../services/matches'
import { makeMatch, NO_VIEWER } from '../../test/matches-fixtures'
import {
  CLOSURE_CTA,
  CLOSURE_LABELS,
  PUBLICAR_EN_MURO_HABILITADO,
  SAME_REPORTER_MESSAGE,
  SUBMIT_ERROR,
  closureNeedsAction,
  closureTeams,
  contactCaptain,
  disputeShareText,
  headToHeadText,
  matchClosure,
  reportSentence,
  reportText,
  resultHeadline,
  scoreSentence,
  scoreText,
  stepScore,
  submitFailure,
  waitingShareText,
  whatsappUrl,
} from './cierre'

const closure = (over: Partial<MatchClosure> = {}): MatchClosure => ({
  status: 'PENDING',
  myReport: null,
  rivalReport: null,
  result: null,
  ...over,
})

const asRival = makeMatch({ viewer: { ...NO_VIEWER, myTeamSide: 'rival' } })
const teams = closureTeams(asRival)!

describe('cierre · lectura defensiva de `closure` (SCRUM-198)', () => {
  it('ausente, null o con forma inesperada → sin cierre', () => {
    expect(matchClosure({})).toBeNull()
    expect(matchClosure({ closure: null })).toBeNull()
    expect(matchClosure({ closure: 'PLAYED' as never })).toBeNull()
    expect(matchClosure({ closure: { status: 'OTRO' } as never })).toBeNull()
  })

  it('normaliza reportes y resultado; descarta números fuera de 0–99 o no enteros', () => {
    expect(
      matchClosure({
        closure: closure({
          status: 'DISPUTED',
          myReport: { home: 3, away: 2, notPlayed: false },
          rivalReport: { notPlayed: true },
        }),
      }),
    ).toEqual({
      status: 'DISPUTED',
      myReport: { home: 3, away: 2, notPlayed: false },
      rivalReport: { notPlayed: true },
      result: null,
    })
    expect(matchClosure({ closure: closure({ status: 'PENDING', myReport: { home: 100, away: 0, notPlayed: false } }) })?.myReport).toBeNull()
    expect(matchClosure({ closure: closure({ status: 'PENDING', myReport: { home: 1.5, away: 0, notPlayed: false } }) })?.myReport).toBeNull()
    expect(matchClosure({ closure: closure({ status: 'PENDING', myReport: 'x' as never }) })?.myReport).toBeNull()
  })

  it('un estado sin el dato que necesita para pintarse se trata como sin cierre', () => {
    expect(matchClosure({ closure: closure({ status: 'PLAYED' }) })).toBeNull()
    expect(matchClosure({ closure: closure({ status: 'WAITING_RIVAL' }) })).toBeNull()
    expect(matchClosure({ closure: closure({ status: 'DISPUTED', myReport: { notPlayed: true } }) })).toBeNull()
    expect(matchClosure({ closure: closure({ status: 'PLAYED', result: { home: 1, away: 1 } }) })?.result).toEqual({ home: 1, away: 1 })
  })
})

describe('cierre · etiquetas y textos', () => {
  it('AC-5: etiquetas del estado', () => {
    expect(CLOSURE_LABELS).toEqual({
      PENDING: 'Falta el resultado',
      WAITING_ME: 'Falta el resultado',
      WAITING_RIVAL: 'Esperando al rival',
      DISPUTED: 'En disputa',
      PLAYED: 'Jugado',
      NOT_PLAYED: 'No jugado',
    })
    expect(Object.keys(CLOSURE_CTA)).toHaveLength(6)
    expect(['PENDING', 'WAITING_ME', 'DISPUTED'].every((s) => closureNeedsAction(s as MatchClosure['status']))).toBe(true)
    expect(['WAITING_RIVAL', 'PLAYED', 'NOT_PLAYED'].some((s) => closureNeedsAction(s as MatchClosure['status']))).toBe(false)
  })

  it('"Publicar en el muro" está encendido desde SCRUM-199', () => {
    expect(PUBLICAR_EN_MURO_HABILITADO).toBe(true)
  })

  it('marcadores y reportes, siempre en orden local – visita y con nombres', () => {
    expect(scoreText({ home: 3, away: 2 })).toBe('3 – 2')
    expect(reportText({ notPlayed: true })).toBe('No se jugó')
    expect(reportText({ home: 0, away: 0, notPlayed: false })).toBe('0 – 0')
    expect(scoreSentence(teams, { home: 3, away: 2 })).toBe('Halcones 3, Leones 2')
    expect(reportSentence(teams, { notPlayed: true })).toBe('El partido no se jugó')
    expect(reportSentence(teams, { home: 1, away: 4, notPlayed: false })).toBe('Halcones 1, Leones 4')
  })

  it('AC-1: el contador no baja de 0 ni pasa de 99', () => {
    expect(stepScore(0, -1)).toBe(0)
    expect(stepScore(0, 1)).toBe(1)
    expect(stepScore(99, 1)).toBe(99)
    expect(stepScore(99, -1)).toBe(98)
  })

  it('equipos: local = quien propuso; "mío" y "otro" según el lado de quien mira', () => {
    expect(teams.home.name).toBe('Halcones')
    expect(teams.away.name).toBe('Leones')
    expect(teams.mine?.name).toBe('Leones')
    expect(teams.other?.name).toBe('Halcones')
    const asProposer = closureTeams(makeMatch({ viewer: { ...NO_VIEWER, myTeamSide: 'proponente' } }))!
    expect(asProposer.mine?.name).toBe('Halcones')
    expect(asProposer.other?.name).toBe('Leones')
    const outsider = closureTeams(makeMatch())!
    expect(outsider.mine).toBeNull()
    expect(outsider.other).toBeNull()
    expect(closureTeams(makeMatch({ teams: [makeMatch().teams[0]] }))).toBeNull()
  })

  it('titular del resultado: ganador local, visita o empate', () => {
    expect(resultHeadline(teams, { home: 3, away: 2 })).toEqual({ lead: 'Ganó', name: 'Halcones' })
    expect(resultHeadline(teams, { home: 0, away: 2 })).toEqual({ lead: 'Ganó', name: 'Leones' })
    expect(resultHeadline(teams, { home: 2, away: 2 })).toEqual({ lead: 'Empate', name: null })
  })

  it('cara a cara: victorias por equipo, empates y sin partidos', () => {
    expect(headToHeadText(teams, { teamAWins: 3, teamBWins: 1, draws: 0, played: 4 })).toBe('Halcones 3 · Leones 1')
    expect(headToHeadText(teams, { teamAWins: 1, teamBWins: 1, draws: 1, played: 3 })).toBe('Halcones 1 · Leones 1 · 1 empate')
    expect(headToHeadText(teams, { teamAWins: 0, teamBWins: 0, draws: 2, played: 2 })).toBe('Halcones 0 · Leones 0 · 2 empates')
    expect(headToHeadText(teams, { teamAWins: 0, teamBWins: 0, draws: 0, played: 0 })).toBe(
      'Todavía no hay partidos jugados entre los dos',
    )
  })

  it('mensajes prearmados: llevan los nombres junto a cada número', () => {
    expect(waitingShareText(teams, { home: 3, away: 2, notPlayed: false })).toBe(
      'Hola, ya cargué en Fénix el resultado Halcones 3, Leones 2. Falta que cargues el tuyo para confirmarlo:',
    )
    expect(waitingShareText(teams, { notPlayed: true })).toContain('que el partido no se jugó')
    expect(disputeShareText(teams, { home: 3, away: 2, notPlayed: false }, { home: 2, away: 2, notPlayed: false })).toBe(
      'Hola, en Fénix cargamos marcadores distintos para Halcones vs Leones. Yo puse: Halcones 3, Leones 2. Tú pusiste: Halcones 2, Leones 2. ¿Lo revisamos?',
    )
    expect(whatsappUrl('Hola ñ', 'https://fenix.test/partidos/m-1/resultado')).toBe(
      'https://wa.me/?text=Hola%20%C3%B1%20https%3A%2F%2Ffenix.test%2Fpartidos%2Fm-1%2Fresultado',
    )
  })
})

describe('cierre · avisar al otro capitán (AC-2)', () => {
  const url = 'https://fenix.test/partidos/m-1/resultado'

  it('con Web Share abre el menú nativo con texto y enlace', async () => {
    const share = vi.fn().mockResolvedValue(undefined)
    const open = vi.fn()
    await expect(contactCaptain('Hola', url, { share }, open)).resolves.toBe('shared')
    expect(share).toHaveBeenCalledWith({ text: 'Hola', url })
    expect(open).not.toHaveBeenCalled()
  })

  it('cerrar el menú no es un error ni abre WhatsApp', async () => {
    const share = vi.fn().mockRejectedValue(new DOMException('cerrado', 'AbortError'))
    const open = vi.fn()
    await expect(contactCaptain('Hola', url, { share }, open)).resolves.toBe('cancelled')
    expect(open).not.toHaveBeenCalled()
  })

  it('sin Web Share, o si el navegador lo rechaza, abre wa.me con el texto y el enlace', async () => {
    const open = vi.fn()
    await expect(contactCaptain('Hola', url, {}, open)).resolves.toBe('whatsapp')
    expect(open).toHaveBeenCalledWith(whatsappUrl('Hola', url))
    const share = vi.fn().mockRejectedValue(new Error('NotAllowedError'))
    await expect(contactCaptain('Hola', url, { share }, open)).resolves.toBe('whatsapp')
    expect(open).toHaveBeenCalledTimes(2)
  })

  it('por defecto abre la pestaña con window.open', async () => {
    const opened = vi.spyOn(window, 'open').mockReturnValue(null)
    await contactCaptain('Hola', url, {})
    expect(opened).toHaveBeenCalledWith(whatsappUrl('Hola', url), '_blank', 'noopener,noreferrer')
    opened.mockRestore()
  })
})

describe('cierre · errores al enviar (AC-6)', () => {
  it.each(['MATCH_NOT_FINISHED', 'MATCH_NOT_CONFIRMED', 'MATCH_ALREADY_CLOSED'])('409 %s: mensaje propio y relectura', (code) => {
    const failure = submitFailure(new ApiError('Conflict', 409, [], 'http', code))
    expect(failure.refetch).toBe(true)
    expect(failure.message).not.toBe('Conflict')
    expect(failure.message).toMatch(/partido/)
  })

  it('403: solo capitanes; 409 sin código conocido: mensaje del servidor y relectura', () => {
    expect(submitFailure(new ApiError('Forbidden', 403))).toEqual({
      message: 'Solo los capitanes de los dos equipos pueden cargar el resultado.',
      refetch: false,
    })
    expect(submitFailure(new ApiError('Algo cambió', 409))).toEqual({ message: 'Algo cambió', refetch: true })
  })

  it('SCRUM-199 · 403 SAME_REPORTER: mensaje propio y sin relectura', () => {
    expect(submitFailure(new ApiError('Forbidden', 403, [], 'http', 'SAME_REPORTER'))).toEqual({
      message: SAME_REPORTER_MESSAGE,
      refetch: false,
    })
    expect(SAME_REPORTER_MESSAGE).toBe('Ya cargaste el resultado por el otro equipo. Falta que lo confirme otro capitán.')
  })

  it('validación, red y errores inesperados: sin relectura', () => {
    expect(submitFailure(new ApiError('Marcador inválido', 400))).toEqual({ message: 'Marcador inválido', refetch: false })
    expect(submitFailure(new ApiError(NETWORK_ERROR_MESSAGE, 0, [], 'network'))).toEqual({
      message: NETWORK_ERROR_MESSAGE,
      refetch: false,
    })
    expect(submitFailure(new TypeError('boom'))).toEqual({ message: SUBMIT_ERROR, refetch: false })
  })
})
