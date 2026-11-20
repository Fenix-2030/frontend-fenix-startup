import { describe, expect, it } from 'vitest'
import { CALLUP_MAX_PLAYERS } from '../../services/callup'
import { makeTeamAvailability } from '../../test/availability-fixtures'
import { captainMember, makeTeamDetail, playerMember } from '../../test/teams-fixtures'
import {
  CALLUP_FALLBACK_TITLE,
  MESSAGE_MAX,
  availableIds,
  callupSavedText,
  callupTitle,
  countsLine,
  cyclePick,
  messageLength,
  messageToSend,
  missingLine,
  noticeLine,
  pickCounts,
  planCallupText,
  planCostText,
  planNoticeText,
  playerAria,
  preselect,
  roleText,
  rosterOf,
  selectionOf,
} from './convocar'
import type { RosterPlayer } from './convocar'
import { toCrew } from './gestion'

const player = (userId: string, name: string, isCaptain = false): RosterPlayer => ({ userId, name, isCaptain })
const ROSTER = [player('u1', 'Ana', true), player('u2', 'Beto'), player('u3', 'Caro'), player('u4', 'Dani')]
// 2031-03-04 es martes (día 2).
const TUESDAY = '2031-03-04'
const member = (userId: string, name: string) => ({ userId, name })

describe('rosterOf', () => {
  it('plantel con los capitanes primero y el resto en su orden', () => {
    const team = makeTeamDetail({
      members: [
        playerMember,
        captainMember,
        { ...playerMember, userId: 'usr-3', user: { ...playerMember.user, id: 'usr-3', name: 'Caro' } },
      ],
    })
    expect(rosterOf(team)).toEqual([
      { userId: 'usr-1', name: 'Ana', isCaptain: true },
      { userId: 'usr-2', name: 'Bob', isCaptain: false },
      { userId: 'usr-3', name: 'Caro', isCaptain: false },
    ])
  })

  it('sin equipo (cargando o falló) no hay plantel', () => {
    expect(rosterOf(null)).toEqual([])
    expect(rosterOf({ members: undefined } as never)).toEqual([])
  })
})

describe('availableIds', () => {
  const crew = toCrew(
    makeTeamAvailability({ '2-tarde': 4 }, {}, { '2-noche': [member('u1', 'Ana'), member('u3', 'Caro')] }),
    7,
  )

  it('quiénes marcaron la franja de esa hora de ese día de la semana', () => {
    expect(availableIds(crew, TUESDAY, 20 * 60)).toEqual(new Set(['u1', 'u3']))
  })

  it('sin el dato devuelve null: sin disponibilidad, sin hora, día inválido o sin la lista de nombres', () => {
    expect(availableIds(null, TUESDAY, 20 * 60)).toBeNull()
    expect(availableIds(crew, TUESDAY, null)).toBeNull()
    expect(availableIds(crew, 'no-es-fecha', 20 * 60)).toBeNull()
    // La franja de la tarde llegó solo con el conteo (así le llega a quien no es capitán).
    expect(availableIds(crew, TUESDAY, 16 * 60)).toBeNull()
  })
})

describe('preselect', () => {
  it('los que pueden: titulares hasta el formato y el resto a la banca, en el orden del plantel', () => {
    expect(preselect(ROSTER, new Set(['u4', 'u2', 'u1']), 2)).toEqual({ u1: 'titular', u2: 'titular', u4: 'banca' })
  })

  it('sin formato, todos los que pueden van de titulares', () => {
    expect(preselect(ROSTER, new Set(['u2', 'u3']), null)).toEqual({ u2: 'titular', u3: 'titular' })
  })

  it('sin saber quién puede no preelige a nadie', () => {
    expect(preselect(ROSTER, null, 7)).toEqual({})
  })

  it('nunca pasa del tope de convocados del contrato', () => {
    const big = Array.from({ length: CALLUP_MAX_PLAYERS + 5 }, (_, index) => player(`p${index}`, `Jugador ${index}`))
    const picks = preselect(big, new Set(big.map((item) => item.userId)), 11)
    expect(Object.keys(picks)).toHaveLength(CALLUP_MAX_PLAYERS)
  })
})

describe('selectionOf · pickCounts', () => {
  it('convocados en el orden del plantel, sin quienes ya no están en el equipo', () => {
    const picks = { u3: 'banca', u1: 'titular', fantasma: 'titular' } as const
    expect(selectionOf(ROSTER, picks)).toEqual([
      { userId: 'u1', role: 'titular' },
      { userId: 'u3', role: 'banca' },
    ])
    expect(pickCounts(ROSTER, picks)).toEqual({ titulares: 1, banca: 1, convened: 2 })
  })
})

describe('cyclePick', () => {
  it('un toque: titular → banca → fuera → titular', () => {
    const titular = cyclePick(ROSTER, {}, 'u2')
    expect(titular).toEqual({ u2: 'titular' })
    const banca = cyclePick(ROSTER, titular, 'u2')
    expect(banca).toEqual({ u2: 'banca' })
    const fuera = cyclePick(ROSTER, banca, 'u2')
    expect(fuera).toEqual({})
    expect(cyclePick(ROSTER, fuera, 'u2')).toEqual({ u2: 'titular' })
  })

  it('no toca a los demás ni muta lo que recibe', () => {
    const picks = { u1: 'titular', u2: 'banca' } as const
    expect(cyclePick(ROSTER, picks, 'u1')).toEqual({ u1: 'banca', u2: 'banca' })
    expect(picks).toEqual({ u1: 'titular', u2: 'banca' })
  })

  it('alguien que no es del plantel no entra', () => {
    const picks = { u1: 'titular' } as const
    expect(cyclePick(ROSTER, picks, 'otro')).toBe(picks)
  })

  it('con el tope de convocados, quien está fuera no entra (pero los convocados se pueden mover)', () => {
    const big = Array.from({ length: CALLUP_MAX_PLAYERS + 1 }, (_, index) => player(`p${index}`, `Jugador ${index}`))
    const full = preselect(big, new Set(big.map((item) => item.userId)), 11)
    const outside = big[CALLUP_MAX_PLAYERS].userId
    expect(cyclePick(big, full, outside)).toBe(full)
    expect(cyclePick(big, full, 'p0').p0).toBe('banca')
  })
})

describe('textos de la ficha', () => {
  it('estado visible bajo el nombre', () => {
    expect(roleText('titular')).toBe('Titular')
    expect(roleText('banca')).toBe('Banca')
    expect(roleText(undefined)).toBe('Fuera')
  })

  it('nombre accesible: quién es, cómo está y qué hace el toque', () => {
    expect(playerAria(ROSTER[0], 'titular')).toBe('Ana, capitán, titular. Toca para pasar a la banca.')
    expect(playerAria(ROSTER[1], 'banca')).toBe('Beto, en la banca. Toca para dejar fuera.')
    expect(playerAria(ROSTER[1], undefined)).toBe('Beto, fuera de la convocatoria. Toca para convocar de titular.')
  })
})

describe('textos del paso', () => {
  it('título con el día del partido; sin día válido, el genérico', () => {
    expect(callupTitle(TUESDAY)).toBe('¿Quiénes van el martes?')
    expect(callupTitle('')).toBe(CALLUP_FALLBACK_TITLE)
  })

  it('conteo contra el formato; sin formato, solo los números', () => {
    expect(countsLine({ titulares: 7, banca: 2, convened: 9 }, 7)).toBe('7 de 7 titulares · 2 en banca')
    expect(countsLine({ titulares: 1, banca: 0, convened: 1 }, null)).toBe('1 titular · 0 en banca')
    expect(countsLine({ titulares: 5, banca: 1, convened: 6 }, null)).toBe('5 titulares · 1 en banca')
  })

  it('quiénes no marcaron que pueden ese día: solo con el dato y si falta alguien', () => {
    expect(missingLine(ROSTER, new Set(['u1', 'u2']), TUESDAY)).toBe('No marcaron que pueden el martes: Caro y Dani.')
    expect(missingLine(ROSTER, new Set(['u1', 'u2', 'u3']), TUESDAY)).toBe('No marcó que puede el martes: Dani.')
    expect(missingLine(ROSTER, new Set(['u1', 'u2']), '')).toBe('No marcaron que pueden: Caro y Dani.')
    expect(missingLine(ROSTER, new Set(['u1', 'u2', 'u3', 'u4']), TUESDAY)).toBeNull()
    expect(missingLine(ROSTER, null, TUESDAY)).toBeNull()
  })

  it('aviso al equipo: nada sin convocados', () => {
    expect(noticeLine(9)).toBe('Les avisamos a los 9 cuando el rival acepte.')
    expect(noticeLine(1)).toBe('Le avisamos cuando el rival acepte.')
    expect(noticeLine(0)).toBeNull()
  })
})

describe('plan del partido (SCRUM-238)', () => {
  it('convocatoria lista en una línea', () => {
    expect(planCallupText({ titulares: 7, banca: 2, convened: 9 })).toBe('7 titulares y 2 en banca')
    expect(planCallupText({ titulares: 1, banca: 0, convened: 1 })).toBe('1 titular')
  })

  it('aviso al equipo como fila: sin punto final; nada sin convocados', () => {
    expect(planNoticeText(9)).toBe('Les avisamos a los 9 cuando el rival acepte')
    expect(planNoticeText(0)).toBeNull()
  })

  it('cuota con su base; sin entre quiénes repartir, solo el total; sin precio, nada', () => {
    const cost = { total: 30_000, perPlayer: 3_400, players: 9 }
    expect(planCostText(cost, 'entre los 9 convocados')).toBe('$3.400 c/u entre los 9 convocados · $30.000 en total')
    expect(planCostText(cost, null)).toBe('$30.000 en total')
    expect(planCostText({ total: 30_000, perPlayer: null, players: null }, 'entre los 9 convocados')).toBe('$30.000 en total')
    expect(planCostText(null, 'entre los 9 convocados')).toBeNull()
  })

  it('el mensaje se cuenta en caracteres y viaja recortado; en blanco no se manda', () => {
    expect(MESSAGE_MAX).toBe(280)
    expect(messageLength('ñandú 👍')).toBe(7)
    expect(messageToSend('  ¿Jugamos el martes?  ')).toBe('¿Jugamos el martes?')
    expect(messageToSend('   \n ')).toBeUndefined()
  })

  it('"Enviado" con convocatoria guardada', () => {
    expect(callupSavedText(9, 'Leones')).toBe('Convocatoria guardada. Les avisamos a los 9 cuando Leones acepte.')
    expect(callupSavedText(1, 'Leones')).toBe('Convocatoria guardada. Le avisamos cuando Leones acepte.')
  })
})
