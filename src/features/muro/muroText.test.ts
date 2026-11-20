import { describe, expect, it } from 'vitest'
import { makeMatch } from '../../test/matches-fixtures'
import {
  attachLabel,
  attachableMatches,
  audienceLabel,
  commentsLabel,
  joinNames,
  matchLine,
  muroEyebrow,
  nextConfirmedMatch,
  relativeTime,
  sideName,
  stampFor,
  summarySides,
} from './muroText'

// 2026-11-12 20:00 en Chile (UTC−3).
const NOW = Date.parse('2026-11-12T23:00:00.000Z')

describe('muroText (SCRUM-172)', () => {
  it('joinNames y muroEyebrow: comas e "y"; sin comunas solo "Muro"', () => {
    expect(joinNames([])).toBe('')
    expect(joinNames(['Ñuñoa'])).toBe('Ñuñoa')
    expect(joinNames(['Ñuñoa', 'Macul'])).toBe('Ñuñoa y Macul')
    expect(joinNames(['Ñuñoa', 'Macul', 'La Florida'])).toBe('Ñuñoa, Macul y La Florida')
    expect(muroEyebrow([])).toBe('Muro')
    expect(muroEyebrow(['Ñuñoa', 'Macul'])).toBe('Muro · Ñuñoa y Macul')
  })

  it('audienceLabel: equipo o comuna', () => {
    expect(audienceLabel({ type: 'team', team: { id: 't', name: 'Halcones' } })).toBe('Halcones')
    expect(audienceLabel({ type: 'comuna', comuna: { id: 'c', name: 'Ñuñoa' } })).toBe('Ñuñoa')
  })

  it('relativeTime: ahora, min, h, ayer, fecha corta (hora de Chile) y vacío si inválida', () => {
    expect(relativeTime('2026-11-12T22:59:40.000Z', NOW)).toBe('ahora')
    expect(relativeTime('2026-11-12T23:00:30.000Z', NOW)).toBe('ahora')
    expect(relativeTime('2026-11-12T22:40:00.000Z', NOW)).toBe('hace 20 min')
    expect(relativeTime('2026-11-12T20:00:00.000Z', NOW)).toBe('hace 3 h')
    // 2026-11-11 22:00 en Chile = ayer.
    expect(relativeTime('2026-11-12T01:00:00.000Z', NOW)).toBe('ayer')
    expect(relativeTime('2026-11-08T15:00:00.000Z', NOW)).toBe('dom 8 nov')
    expect(relativeTime('no-es-fecha', NOW)).toBe('')
  })

  it('matchLine: día · hora · cancha en hora de Chile; solo cancha si la fecha es inválida', () => {
    expect(matchLine({ startAt: '2030-10-26T21:00:00.000Z', venue: { name: 'Cancha Ñuñoa' } })).toBe(
      'sáb 26 oct · 18:00 · Cancha Ñuñoa',
    )
    expect(matchLine({ startAt: 'x', venue: { name: 'Cancha' } })).toBe('Cancha')
  })

  it('stampFor: confirmado y propuesto con sello; rechazado y cancelado sin sello', () => {
    expect(stampFor('confirmado')).toBe('confirmado')
    expect(stampFor('propuesto')).toBe('propuesto')
    expect(stampFor('rechazado')).toBeNull()
    expect(stampFor('cancelado')).toBeNull()
  })

  it('commentsLabel: Comentar / 1 comentario / N comentarios', () => {
    expect(commentsLabel(0)).toBe('Comentar')
    expect(commentsLabel(1)).toBe('1 comentario')
    expect(commentsLabel(7)).toBe('7 comentarios')
  })

  it('sideName y summarySides: lados del MatchSummary y "Por definir"', () => {
    expect(sideName(null)).toBe('Por definir')
    expect(summarySides(makeMatch())).toEqual({
      proponente: { id: 'team-1', name: 'Halcones' },
      rival: { id: 'team-2', name: 'Leones' },
    })
    const legacy = makeMatch({
      teams: [
        { id: 'a', name: 'A', sport: 'futbol', logoUrl: null, side: null },
        { id: 'b', name: 'B', sport: 'futbol', logoUrl: null, side: null },
      ],
    })
    expect(summarySides(legacy)).toEqual({ proponente: { id: 'a', name: 'A' }, rival: { id: 'b', name: 'B' } })
    expect(summarySides(makeMatch({ teams: [] }))).toEqual({ proponente: null, rival: null })
  })

  it('attachableMatches y nextConfirmedMatch: solo futuros; próximo = primer confirmado', () => {
    const past = makeMatch({ id: 'past', status: 'confirmado', startAt: '2026-01-01T12:00:00.000Z' })
    const proposed = makeMatch({ id: 'prop', status: 'propuesto' })
    const confirmed = makeMatch({ id: 'conf', status: 'confirmado', startAt: '2030-11-01T21:00:00.000Z' })
    const cancelled = makeMatch({ id: 'canc', status: 'cancelado' })
    const all = [past, proposed, confirmed, cancelled]
    expect(attachableMatches(all, NOW).map((m) => m.id)).toEqual(['prop', 'conf'])
    expect(nextConfirmedMatch(all, NOW)?.id).toBe('conf')
    expect(nextConfirmedMatch([past, proposed], NOW)).toBeNull()
  })

  it('attachLabel: equipos y fecha; sin fecha válida solo equipos', () => {
    expect(attachLabel(makeMatch())).toBe('Halcones vs Leones · sáb 26 oct · 18:00')
    expect(attachLabel(makeMatch({ startAt: 'x', teams: [] }))).toBe('Por definir vs Por definir')
  })
})
