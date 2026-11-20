import { describe, expect, it } from 'vitest'
import { SENT_SEQUENCE_MS, SENT_STATE_TEXT, sentSteps } from './enviado'

describe('enviado · textos de "Enviado" (SCRUM-239)', () => {
  it('tres momentos: ya salió, se espera al rival por su nombre y, si acepta, se juega', () => {
    expect(sentSteps('Leones')).toEqual([
      { state: 'done', text: 'Desafío enviado' },
      { state: 'current', text: 'Esperando a Leones' },
      { state: 'pending', text: '¡Se juega!' },
    ])
  })

  it('cada estado tiene su texto para quien no ve la marca', () => {
    expect(SENT_STATE_TEXT).toEqual({ done: 'listo', current: 'ahora', pending: 'falta' })
  })

  it('la secuencia dura 1,2 s (SCRUM-214)', () => {
    expect(SENT_SEQUENCE_MS).toBe(1200)
  })
})
