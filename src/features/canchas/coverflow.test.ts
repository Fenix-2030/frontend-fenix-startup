import { describe, expect, it } from 'vitest'
import { OUT_MS } from './useVenueSelector'
import {
  DRAG_THRESHOLD_MOUSE,
  DRAG_THRESHOLD_TOUCH,
  FILTER_ENTER_MS,
  FILTER_OUT_MS,
  cardHeight,
  cardOpacity,
  cardTransform,
  cardTransition,
  cardWidth,
  cardZ,
  dragOffset,
  dragThreshold,
  nodeIndices,
  releaseTarget,
  spacing,
} from './coverflow'

describe('SCRUM-76 · geometría del coverflow "Marquesina" (SPEC §4.2)', () => {
  it('tamaños: 300 px en desktop; 66 % del viewport con tope 270 en mobile; alto ×1,38', () => {
    expect(cardWidth(1280)).toBe(300)
    expect(cardWidth(900)).toBe(300)
    expect(cardWidth(390)).toBe(257)
    expect(cardWidth(320)).toBe(211)
    expect(cardWidth(899)).toBe(270)
    expect(cardHeight(300)).toBe(414)
    expect(spacing(300, true)).toBeCloseTo(216)
    expect(spacing(257, false)).toBeCloseTo(195.32)
  })

  it('activa sin transformación; vecinas a ±35°, −150 px y escala .86', () => {
    expect(cardTransform(0, 300, true)).toBe('translate3d(0.0px,0,0.0px) rotateY(0.00deg) scale(1.000)')
    expect(cardTransform(1, 300, true)).toBe('translate3d(216.0px,0,-150.0px) rotateY(-35.00deg) scale(0.860)')
    expect(cardTransform(-1, 300, true)).toBe('translate3d(-216.0px,0,-150.0px) rotateY(35.00deg) scale(0.860)')
  })

  it('más allá de la vecina, la separación se comprime a ×0,62 y la profundidad topa en −450', () => {
    // d=2, wide: x = 216 + 216·0,62 = 349,92
    expect(cardTransform(2, 300, true)).toBe('translate3d(349.9px,0,-300.0px) rotateY(-35.00deg) scale(0.860)')
    expect(cardTransform(5, 300, true)).toContain(',-450.0px)')
  })

  it('arrastre fraccionario interpola ángulo, profundidad y escala', () => {
    expect(cardTransform(0.5, 300, true)).toBe('translate3d(108.0px,0,-75.0px) rotateY(-17.50deg) scale(0.930)')
  })

  it('visibles: 1 vecina por lado en mobile, 2 en desktop (+0,35)', () => {
    expect(cardOpacity(1, false)).toBe(1)
    expect(cardOpacity(1.4, false)).toBe(0)
    expect(cardOpacity(2, true)).toBe(1)
    expect(cardOpacity(2.4, true)).toBe(0)
    expect(cardZ(0)).toBe(100)
    expect(cardZ(-2)).toBe(80)
  })

  it('SCRUM-119 AC-4: salida de 190 ms; salida + entrada nominales = 440 ms bajo el tope de 450 del SPEC §4.2', () => {
    expect(FILTER_OUT_MS).toBe(190)
    expect(OUT_MS).toBe(FILTER_OUT_MS)
    expect(FILTER_ENTER_MS).toBe(250)
    // Los 2 rAF entre `pre` y `enter` no son una constante (1–2 frames según el refresco).
    expect(FILTER_OUT_MS + FILTER_ENTER_MS).toBeLessThanOrEqual(440)
  })

  it('SCRUM-119 AC-3: umbral de gesto de 10 px con mouse y 6 px con touch/pen', () => {
    expect(dragThreshold('mouse')).toBe(DRAG_THRESHOLD_MOUSE)
    expect(DRAG_THRESHOLD_MOUSE).toBe(10)
    expect(dragThreshold('touch')).toBe(DRAG_THRESHOLD_TOUCH)
    expect(dragThreshold('pen')).toBe(6)
    expect(dragThreshold(undefined)).toBe(6)
  })

  it('transiciones por fase', () => {
    const base = { d: 0, wide: true, dragging: false }
    expect(cardTransition({ ...base, phase: 'idle' })).toBe('transform 420ms cubic-bezier(.22,1.18,.36,1), opacity 300ms ease')
    expect(cardTransition({ ...base, phase: 'out' })).toBe('transform 190ms cubic-bezier(.4,0,1,1), opacity 190ms ease-in')
    expect(cardTransition({ ...base, phase: 'enter' })).toBe('transform 250ms cubic-bezier(0,0,.2,1), opacity 250ms ease-out')
    expect(cardTransition({ ...base, phase: 'pre' })).toBe('none')
    expect(cardTransition({ ...base, dragging: true, phase: 'idle' })).toBe('none')
    expect(cardTransition({ ...base, d: 3.5, phase: 'idle' })).toBe('none')
  })

  it('7 nodos reciclados por índice módulo 7, sin índices fuera de rango', () => {
    expect(nodeIndices(0, 20)).toEqual([0, 1, 2, 3, null, null, null])
    expect(nodeIndices(10, 20)).toEqual([7, 8, 9, 10, 11, 12, 13])
    expect(nodeIndices(19, 20)).toEqual([null, null, 16, 17, 18, 19, null])
    expect(nodeIndices(1, 2)).toEqual([0, 1, null, null, null, null, null])
  })

  it('arrastre con resistencia ×0,3 fuera de los extremos', () => {
    expect(dragOffset(-100, 2, 10, 200)).toBeCloseTo(0.5)
    // En el inicio, tirar hacia la izquierda (dx>0): t = −0,5 → −0,15.
    expect(dragOffset(100, 0, 10, 200)).toBeCloseTo(-0.15)
    expect(dragOffset(-100, 9, 10, 200)).toBeCloseTo(0.15)
  })

  it('al soltar: posición + impulso, acotado a ±3 pasos y al rango', () => {
    expect(releaseTarget(2, 0.4, 0, 200, 10)).toBe(2)
    expect(releaseTarget(2, 0.6, 0, 200, 10)).toBe(3)
    // Velocidad −2 px/ms hacia la izquierda: fling = 2·160/200 = 1,6.
    expect(releaseTarget(2, 0, -2, 200, 10)).toBe(4)
    expect(releaseTarget(2, 0, -50, 200, 10)).toBe(5)
    expect(releaseTarget(8, 0, -50, 200, 10)).toBe(9)
    expect(releaseTarget(0, -0.4, 5, 200, 10)).toBe(0)
  })
})
