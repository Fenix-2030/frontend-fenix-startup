/**
 * Épica SCRUM-213 · "Enviado" de gestión (SCRUM-239) con la secuencia de SCRUM-214. Sin React:
 * textos y tiempos de la pantalla que confirma el envío.
 */

/** Sello que cae sobre los escudos, rotado −6°. */
export const SENT_STAMP = 'Enviado'
export const SENT_STEPS_LABEL = 'Estado del desafío'
export const MURO_LINK_LABEL = 'Volver al muro'

/** La secuencia completa (SCRUM-214): una sola vez y nunca más de 1,2 s. */
export const SENT_SEQUENCE_MS = 1200

export type SentStepState = 'done' | 'current' | 'pending'

export interface SentStep {
  state: SentStepState
  text: string
}

/** Lo que el estado significa, para quien no ve el punto ni el check. */
export const SENT_STATE_TEXT: Record<SentStepState, string> = {
  done: 'listo',
  current: 'ahora',
  pending: 'falta',
}

/**
 * Los tres momentos del desafío vistos desde quien lo envía: ya salió, falta que el rival
 * responda y, si acepta, se juega. Nada de plazos: la app no sabe cuánto demora en responder.
 */
export function sentSteps(rivalName: string): SentStep[] {
  return [
    { state: 'done', text: 'Desafío enviado' },
    { state: 'current', text: `Esperando a ${rivalName}` },
    { state: 'pending', text: '¡Se juega!' },
  ]
}
