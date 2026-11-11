import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from 'react'
import type { SportToken } from '../../constants/sports'
import type { VenueSummary } from '../../services/venues'
import {
  PERSPECTIVE,
  PICO_TILT,
  PICO_TRANSITION,
  cardHeight,
  cardOpacity,
  cardTransform,
  cardTransition,
  cardWidth,
  cardZ,
  DRAG_THRESHOLD_TOUCH,
  dragOffset,
  dragThreshold,
  isWide,
  nodeIndices,
  releaseTarget,
  spacing,
  visibleNeighbors,
} from './coverflow'
import type { Phase, PicoPhase } from './coverflow'
import { TarjetaCancha } from './TarjetaCancha'
import { comunaLabel, illustrationSport, venueLabel } from './venueText'

interface SceneProps {
  venues: VenueSummary[]
  total: number
  idx: number
  onIdx: (i: number, focus?: boolean) => void
  onChoose: (v: VenueSummary) => void
  onEnd: () => void
  phase: Phase
  /** Transición de filtro en curso: el listado visible no es el vigente (sin navegación). */
  busy?: boolean
  /** SCRUM-118: momento pico (ver `PicoPhase`). */
  pico?: PicoPhase | null
  /** Ir al detalle ya (Saltar, Escape u otro toque durante el pico). */
  onSkipPico?: () => void
  sport: SportToken
  viewportW: number
}

const WHEEL_STEP = 50
const WHEEL_GAP_MS = 220

/**
 * SCRUM-76 · Escena coverflow "Marquesina" (SPEC SCRUM-74 §4.2–4.3): 7 nodos reciclados,
 * swipe con impulso, rueda, teclado (← → Inicio Fin) y tabindex itinerante. Solo se animan
 * `transform` y `opacity`; `will-change` solo en la activa.
 */
export function CoverflowScene({
  venues,
  total,
  idx,
  onIdx,
  onChoose,
  onEnd,
  phase,
  busy = false,
  pico = null,
  onSkipPico,
  sport,
  viewportW,
}: SceneProps) {
  const wide = isWide(viewportW)
  const W = cardWidth(viewportW)
  const H = cardHeight(W)
  const sp = spacing(W, wide)
  const count = venues.length

  const [drag, setDragState] = useState(0)
  const dragRef = useRef(0)
  const [dragging, setDragging] = useState(false)
  const sceneRef = useRef<HTMLDivElement>(null)
  const nodeRefs = useRef<(HTMLButtonElement | null)[]>([])
  const gesture = useRef({ x0: 0, y0: 0, threshold: DRAG_THRESHOLD_TOUCH, moved: false, lastX: 0, lastT: 0, vel: 0, suppress: false })
  const wheel = useRef({ acc: 0, last: -Infinity })
  // Valores vigentes para los handlers del gesto (registrados una vez por gesto).
  const live = useRef({ idx, count, sp, onIdx })
  useEffect(() => {
    live.current = { idx, count, sp, onIdx }
  })

  const pos = idx + drag
  const center = Math.round(pos)
  const slots = nodeIndices(center, count)

  // `inert` en las tarjetas invisibles (React 18 no lo soporta como prop).
  useEffect(() => {
    nodeRefs.current.forEach((el) => {
      if (!el) return
      if (el.dataset.hidden === '1') el.setAttribute('inert', '')
      else el.removeAttribute('inert')
    })
  })

  // Rueda / trackpad: listener no pasivo para poder evitar el scroll horizontal del navegador.
  useEffect(() => {
    const el = sceneRef.current
    if (!el) return undefined
    const onWheel = (e: WheelEvent) => {
      const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY
      if (Math.abs(d) < 2) return
      // Solo se captura el gesto horizontal; el vertical sigue siendo scroll de la página.
      if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return
      e.preventDefault()
      wheel.current.acc += d
      const now = performance.now()
      if (Math.abs(wheel.current.acc) > WHEEL_STEP && now - wheel.current.last > WHEEL_GAP_MS) {
        live.current.onIdx(live.current.idx + (wheel.current.acc > 0 ? 1 : -1))
        wheel.current.acc = 0
        wheel.current.last = now
      }
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [])

  // Handlers estables (creados una vez): se registran en pointerdown y se quitan en pointerup/cancel.
  // Leen los valores vigentes desde `live`, así un prefetch a mitad de gesto no los deja viejos.
  const [handlers] = useState(() => {
    const h = {
      move: (e: PointerEvent) => {
        const g = gesture.current
        const dx = e.clientX - g.x0
        if (!g.moved) {
          const dy = e.clientY - g.y0
          if (Math.abs(dx) < g.threshold && Math.abs(dy) < g.threshold) return
          if (Math.abs(dy) > Math.abs(dx)) {
            // Gesto vertical (scroll): el clic que llega al soltar no debe elegir una tarjeta.
            g.suppress = true
            h.detach()
            window.addEventListener('pointerup', h.release)
            window.addEventListener('pointercancel', h.release)
            return
          }
          g.moved = true
        }
        const now = performance.now()
        g.vel = (e.clientX - g.lastX) / Math.max(1, now - g.lastT)
        g.lastX = e.clientX
        g.lastT = now
        const d = dragOffset(dx, live.current.idx, live.current.count, live.current.sp)
        dragRef.current = d
        setDragging(true)
        setDragState(d)
      },
      up: () => {
        h.detach()
        const g = gesture.current
        if (!g.moved) return
        // SCRUM-156: el clic que llega al soltar el arrastre lo consume `onClick`; si no llega,
        // la marca se limpia en el próximo pointerdown o tecla (sin `setTimeout`).
        g.suppress = true
        const { idx: i, count: n, sp: s2, onIdx: go } = live.current
        const target = releaseTarget(i, dragRef.current, g.vel, s2, n)
        dragRef.current = 0
        setDragState(0)
        setDragging(false)
        go(target)
      },
      /**
       * Fin del gesto vertical. SCRUM-156: `suppress` sigue en pie hasta que `onClick` consume el
       * clic de ese gesto (con touch llega después de un `setTimeout(0)`, por eso ya no se usa) o
       * hasta el próximo pointerdown o tecla, si el navegador no manda clic (pointercancel).
       */
      release: () => {
        h.detachRelease()
      },
      detach: () => {
        window.removeEventListener('pointermove', h.move)
        window.removeEventListener('pointerup', h.up)
        window.removeEventListener('pointercancel', h.up)
      },
      detachRelease: () => {
        window.removeEventListener('pointerup', h.release)
        window.removeEventListener('pointercancel', h.release)
      },
    }
    return h
  })
  // SCRUM-119: al desmontar a mitad de un gesto vertical también se quita `release` de `window`.
  useEffect(
    () => () => {
      handlers.detach()
      handlers.detachRelease()
    },
    [handlers],
  )

  function onPointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    if (e.button) return
    if (pico === 'enter') {
      // Otro toque durante el pico: directo al detalle.
      onSkipPico?.()
      return
    }
    const g = gesture.current
    // SCRUM-156: un gesto nuevo nunca hereda la supresión del anterior.
    g.suppress = false
    g.x0 = e.clientX
    g.y0 = e.clientY
    g.threshold = dragThreshold(e.pointerType)
    g.moved = false
    g.lastX = e.clientX
    g.lastT = performance.now()
    g.vel = 0
    if (busy || pico) return
    window.addEventListener('pointermove', handlers.move)
    window.addEventListener('pointerup', handlers.up)
    window.addEventListener('pointercancel', handlers.up)
  }

  function onKeyDown(e: ReactKeyboardEvent<HTMLDivElement>) {
    // SCRUM-156: Enter/Espacio sobre una tarjeta generan un clic de teclado; no lo frena un gesto
    // de puntero anterior que no trajo su propio clic.
    gesture.current.suppress = false
    if (busy || pico) return
    if (e.key === 'ArrowRight') onIdx(idx + 1, true)
    else if (e.key === 'ArrowLeft') onIdx(idx - 1, true)
    else if (e.key === 'Home') onIdx(0, true)
    else if (e.key === 'End') onEnd()
    else return
    e.preventDefault()
  }

  const vis = visibleNeighbors(wide)
  const atStart = busy || Boolean(pico) || idx <= 0
  const atEnd = busy || Boolean(pico) || idx >= total - 1

  return (
    <div role="region" aria-roledescription="carrusel" aria-label="Canchas" onKeyDown={onKeyDown} className="pzc-carousel">
      <div
        ref={sceneRef}
        className="pzc-scene"
        style={{ height: H + 40, perspective: `${PERSPECTIVE}px` }}
        onPointerDown={onPointerDown}
        data-testid="pzc-scene"
      >
        {slots.map((i, k) => {
          if (i === null) {
            return (
              <button
                key={k}
                ref={(el) => {
                  nodeRefs.current[k] = el
                }}
                type="button"
                className="pzc-node"
                data-hidden="1"
                tabIndex={-1}
                aria-hidden="true"
                style={{ display: 'none' }}
              />
            )
          }
          const v = venues[i]
          const d = i - pos
          const active = i === idx
          let op = cardOpacity(d, wide)
          let tf = cardTransform(d, W, wide)
          if (phase === 'out' || phase === 'pre') {
            tf += ' translateZ(-500px)'
            op = 0
          }
          // Momento pico: la activa avanza (+260 px) y su cancha pasa a rasante; el resto se aleja.
          const posed = pico === 'enter' || pico === 'pose'
          if (posed) {
            if (active) tf += ' translateZ(260px)'
            else {
              tf += ' translateZ(-200px)'
              op = 0
            }
          }
          const transition =
            pico === 'pose' ? 'none' : pico === 'enter' || pico === 'leave' ? PICO_TRANSITION : cardTransition({ d, wide, dragging, phase })
          const hidden = op < 0.5 || (posed && !active)
          return (
            <button
              key={k}
              ref={(el) => {
                nodeRefs.current[k] = el
              }}
              type="button"
              className="pzc-node"
              data-hidden={hidden ? '1' : '0'}
              data-active={active ? '1' : '0'}
              aria-label={venueLabel(v)}
              tabIndex={active ? 0 : -1}
              onClick={() => {
                if (gesture.current.suppress) {
                  // SCRUM-156: el clic del gesto (arrastre o scroll vertical) se consume una vez.
                  gesture.current.suppress = false
                  return
                }
                if (pico) {
                  if (pico === 'enter') onSkipPico?.()
                  return
                }
                if (active) onChoose(v)
                else onIdx(i, true)
              }}
              style={{
                width: W,
                height: H,
                marginLeft: -W / 2,
                transform: tf,
                opacity: op,
                zIndex: cardZ(d),
                transition,
                willChange: active ? 'transform' : 'auto',
                display: Math.abs(d) >= vis + 1.5 && op === 0 ? 'none' : 'block',
              }}
            >
              <TarjetaCancha
                dim={i !== center}
                tilt={active && posed ? PICO_TILT : 0}
                card={{
                  name: v.name,
                  comuna: comunaLabel(v),
                  sports: v.sports,
                  inTeam: Boolean(v.inTeamComunas),
                  sport: illustrationSport(v, sport),
                  photo: v.photos[0],
                }}
              />
            </button>
          )
        })}
        {pico === 'enter' ? (
          <button type="button" className="pzc-skip" onClick={() => onSkipPico?.()}>
            Saltar
          </button>
        ) : null}
      </div>
      <div className="pzc-arrows">
        <button
          type="button"
          className="pzc-arrow"
          aria-label="Cancha anterior"
          aria-disabled={atStart}
          onClick={() => !atStart && onIdx(idx - 1)}
        >
          ←
        </button>
        <p className="pzc-counter" aria-hidden="true">
          {idx + 1} de {total}
        </p>
        <button
          type="button"
          className="pzc-arrow"
          aria-label="Cancha siguiente"
          aria-disabled={atEnd}
          onClick={() => !atEnd && onIdx(idx + 1)}
        >
          →
        </button>
      </div>
    </div>
  )
}

