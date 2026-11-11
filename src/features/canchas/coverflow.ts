/**
 * SCRUM-76 · Geometría del coverflow "Marquesina" (SPEC SCRUM-74 §4.2, dirección 1a).
 * Funciones puras: los valores son los del prototipo de Claude Design.
 */

/** Desde este ancho de viewport: tarjetas de 300 px y 2 vecinas visibles por lado. */
export const WIDE_MIN = 900
/** Nodos 3D en el DOM (activo ± 3), reciclados por índice módulo 7. */
export const NODES = 7
export const PERSPECTIVE = 1200
/** Página de canchas que se pide al backend. */
export const PAGE_SIZE = 12
/** Se pide la página siguiente cuando el activo está a esta distancia del final cargado. */
export const PREFETCH_AHEAD = 4
/** Espera antes de pedir la página siguiente (SPEC §4.3). */
export const PREFETCH_DELAY_MS = 250

/**
 * Movimiento mínimo para que un toque cuente como gesto (arrastre o scroll vertical) y no como clic.
 * SCRUM-119: con mouse el umbral es mayor (el temblor del clic no debe anularlo).
 */
export const DRAG_THRESHOLD_TOUCH = 6
export const DRAG_THRESHOLD_MOUSE = 10
export const dragThreshold = (pointerType: string | undefined) =>
  pointerType === 'mouse' ? DRAG_THRESHOLD_MOUSE : DRAG_THRESHOLD_TOUCH

export const isWide = (viewportW: number) => viewportW >= WIDE_MIN

/** Ancho de tarjeta: 300 px en desktop; 66 % del viewport (tope 270) en mobile. */
export function cardWidth(viewportW: number): number {
  return isWide(viewportW) ? 300 : Math.round(Math.min(270, viewportW * 0.66))
}

export const cardHeight = (w: number) => Math.round(w * 1.38)

/** Separación horizontal entre el centro de la activa y el de la vecina. */
export function spacing(w: number, wide: boolean): number {
  return w * (wide ? 0.72 : 0.76)
}

/** Vecinas visibles por lado. */
export const visibleNeighbors = (wide: boolean) => (wide ? 2 : 1)

/**
 * Transformación de una tarjeta a distancia `d` (fraccionaria con arrastre) del activo:
 * vecinas a ±35°, −150 px de profundidad por paso (tope −450) y escala .86.
 */
export function cardTransform(d: number, w: number, wide: boolean): string {
  const ad = Math.abs(d)
  const s = Math.sign(d)
  const sp = spacing(w, wide)
  const x = ad <= 1 ? d * sp : s * (sp + (ad - 1) * sp * 0.62)
  const z = -Math.min(ad, 3) * 150
  const ry = -s * Math.min(ad, 1) * 35
  const sc = 1 - Math.min(ad, 1) * 0.14
  // `+ 0` normaliza −0 a 0 (evita "-0.00deg" en la salida).
  return `translate3d(${(x + 0).toFixed(1)}px,0,${(z + 0).toFixed(1)}px) rotateY(${(ry + 0).toFixed(2)}deg) scale(${sc.toFixed(3)})`
}

/** Opacidad: visibles hasta `vis + 0,35`; el resto 0 (y además `inert`). */
export function cardOpacity(d: number, wide: boolean): number {
  return Math.abs(d) <= visibleNeighbors(wide) + 0.35 ? 1 : 0
}

export const cardZ = (d: number) => 100 - Math.round(Math.abs(d) * 10)

export type Phase = 'idle' | 'out' | 'pre' | 'enter'

/** Transición CSS de una tarjeta según la fase (SPEC §4.2, tabla de transiciones). */
/**
 * Cambio de filtro (SPEC SCRUM-74 §4.2, total ≤ 450 ms): salida → `pre` → 2 rAF → entrada.
 * SCRUM-119: la salida baja de 200 a 190 ms para cumplir el tope del SPEC.
 */
export const FILTER_OUT_MS = 190
export const FILTER_ENTER_MS = 250

export function cardTransition(opts: { d: number; wide: boolean; dragging: boolean; phase: Phase }): string {
  const { d, wide, dragging, phase } = opts
  if (dragging || phase === 'pre' || Math.abs(d) >= visibleNeighbors(wide) + 1.5) return 'none'
  if (phase === 'out') return `transform ${FILTER_OUT_MS}ms cubic-bezier(.4,0,1,1), opacity ${FILTER_OUT_MS}ms ease-in`
  if (phase === 'enter') return `transform ${FILTER_ENTER_MS}ms cubic-bezier(0,0,.2,1), opacity ${FILTER_ENTER_MS}ms ease-out`
  return 'transform 420ms cubic-bezier(.22,1.18,.36,1), opacity 300ms ease'
}

/** Índices (o null) que ocupan los 7 nodos reciclados alrededor de `center`. */
export function nodeIndices(center: number, count: number): (number | null)[] {
  const out: (number | null)[] = []
  for (let k = 0; k < NODES; k++) {
    let found: number | null = null
    for (let j = center - 3; j <= center + 3; j++) {
      if (((j % NODES) + NODES) % NODES === k) {
        found = j
        break
      }
    }
    out.push(found !== null && found >= 0 && found < count ? found : null)
  }
  return out
}

/** Arrastre: −dx/sp, con resistencia ×0,3 fuera de los extremos. */
export function dragOffset(dx: number, idx: number, count: number, sp: number): number {
  let drag = -dx / sp
  const t = idx + drag
  if (t < 0) drag = -idx + t * 0.3
  else if (t > count - 1) drag = count - 1 - idx + (t - (count - 1)) * 0.3
  return drag
}

/** Índice al soltar: posición + impulso (vel en px/ms), acotado a ±3 y al rango. */
export function releaseTarget(idx: number, drag: number, vel: number, sp: number, count: number): number {
  const fling = Math.max(-3, Math.min(3, (-vel * 160) / sp))
  return Math.max(0, Math.min(count - 1, Math.round(idx + drag + fling)))
}

/** SCRUM-118 · Momento pico "entrar a la cancha" (SPEC §5). */
export const PICO_MS = 620
export const PICO_TILT = 55
export const PICO_TRANSITION = 'transform 650ms cubic-bezier(.2,.7,.2,1), opacity 400ms ease'
/**
 * `enter`: la activa avanza y se inclina, el resto se aleja (con transición).
 * `pose`: esa misma pose sin transición (al volver del detalle).
 * `leave`: de la pose al reposo con la transición del pico (camino inverso).
 */
export type PicoPhase = 'enter' | 'pose' | 'leave'
