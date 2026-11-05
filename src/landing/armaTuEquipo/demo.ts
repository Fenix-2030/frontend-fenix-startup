/**
 * SCRUM-72 · Lógica pura de la demo "1 · Arma tu equipo" (spec SCRUM-69, dirección Pizarra).
 * Es una demo local: no llama a la API ni guarda nada.
 */
import type { Sport } from '../pizarra/engine'

/** Hito de la demo: con 5 fichas "ya tienen equipo" (referencia 5 vs 5, no un cupo). */
export const DEMO_TARGET = 5
export const NAME_MAX = 30
export const EXAMPLE_NAME = 'Halcones del Barrio'
/** Iniciales de ejemplo de los jugadores que se suman (las mismas fichas del hero). */
export const EXAMPLE_PLAYERS = ['JP', 'CR', 'SA', 'TF'] as const
/** La primera ficha es siempre la tuya y lleva la cinta de capitán. */
export const YOU = 'TÚ'

export const SPORT_LABEL: Record<Sport, string> = { futbol: 'Fútbol', basket: 'Básquet' }

const STOPWORDS = new Set(['de', 'del', 'la', 'las', 'el', 'los', 'y', 'fc', 'cd'])

/** Solo letras y números (NFC): fuera emojis, banderas, signos y acentos sueltos. */
const glyphs = (word: string) => [...word.normalize('NFC')].filter((ch) => /[\p{L}\p{N}]/u.test(ch))

/** "Halcones del Barrio" → "HB". Sin nombre: "TE" (tu equipo). Siempre 1–2 caracteres. */
export function initialsOf(name: string): string {
  const words = name
    .trim()
    .split(/\s+/)
    .filter((w) => !STOPWORDS.has(w.toLowerCase()))
    .map(glyphs)
    .filter((g) => g.length > 0)
  if (words.length === 0) return 'TE'
  const letters = words.length === 1 ? words[0].slice(0, 2) : [words[0][0], words[1][0]]
  // toUpperCase puede alargar ("ß" → "SS"): se recorta a 2 después.
  return [...letters.join('').toLocaleUpperCase('es-CL')].slice(0, 2).join('')
}

export interface DemoState {
  name: string
  sport: Sport
  /** Iniciales en orden de llegada; la primera es `YOU`. */
  players: string[]
  /** Hubo al menos un gesto (para medir `demo_equipo_inicio` una sola vez). */
  started: boolean
}

export type DemoAction =
  | { type: 'name'; value: string }
  | { type: 'sport'; value: Sport }
  | { type: 'add' }
  | { type: 'example' }
  | { type: 'reset' }

export const INITIAL: DemoState = { name: '', sport: 'futbol', players: [YOU], started: false }

export function demoReducer(state: DemoState, action: DemoAction): DemoState {
  switch (action.type) {
    case 'name':
      return { ...state, name: action.value.slice(0, NAME_MAX), started: true }
    case 'sport':
      return { ...state, sport: action.value, started: true }
    case 'add': {
      if (state.players.length >= DEMO_TARGET) return state
      return { ...state, players: [...state.players, EXAMPLE_PLAYERS[state.players.length - 1]], started: true }
    }
    case 'example':
      return {
        ...state,
        name: state.name.trim() ? state.name : EXAMPLE_NAME,
        players: [YOU, ...EXAMPLE_PLAYERS],
        started: true,
      }
    case 'reset':
      return { ...INITIAL, started: state.started }
  }
}

export const isComplete = (s: DemoState) => s.players.length >= DEMO_TARGET

/** "Te faltan 2 para jugar 5 vs 5" — un hito, nunca "3/5". */
export function progressText(count: number): string {
  const left = DEMO_TARGET - count
  if (left <= 0) return '¡Ya tienen equipo para jugar 5 vs 5!'
  return left === 1 ? 'Te falta 1 para jugar 5 vs 5' : `Te faltan ${left} para jugar 5 vs 5`
}

/**
 * Formación del hero (FORMS) comprimida hacia el propio arco (x · 0,8) para que ninguna ficha
 * quede bajo el escudo del círculo central. Devuelve posición en % de la cancha.
 */
export function slotPosition([x, y]: readonly [number, number]) {
  return { left: `${((x * 0.8) / 1000) * 100}%`, top: `${(y / 600) * 100}%` }
}

/**
 * Texto del `aria-live`: cambia solo con gestos discretos (sumar, deporte, completar), nunca al
 * escribir el nombre, para no anunciar cada tecla. El nombre lo lee el resumen al recibir el foco.
 */
export function liveText(count: number, sport: Sport): string {
  if (count >= DEMO_TARGET) return `¡Ya tienen equipo! ${SPORT_LABEL[sport]}, ${count} jugadores.`
  return `${SPORT_LABEL[sport]}: ${count} ${count === 1 ? 'jugador' : 'jugadores'}. ${progressText(count)}.`
}
