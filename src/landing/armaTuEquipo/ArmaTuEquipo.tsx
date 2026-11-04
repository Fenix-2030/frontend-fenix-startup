import { useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { track } from '../../analytics/events'
import { ROUTES } from '../../constants/routes'
import { FORMS, linesFor } from '../pizarra/engine'
import type { Sport } from '../pizarra/engine'
import { trackHeroCta } from '../pizarra/tracking'
import { useMediaQuery } from '../pizarra/useMediaQuery'
import { MIN_MOTION_HEIGHT } from '../pizarra/HeroPizarra'
import {
  DEMO_TARGET,
  INITIAL,
  NAME_MAX,
  SPORT_LABEL,
  demoReducer,
  initialsOf,
  isComplete,
  progressText,
  slotPosition,
} from './demo'
import './armaTuEquipo.css'

const SPORTS: readonly Sport[] = ['futbol', 'basket']

/** Polilíneas de la cancha (1000×600) → atributo `d` de un path. */
function toPath(points: [number, number][]): string {
  return points.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('')
}

/** Cancha vista desde arriba en líneas amarillas; se redibuja (pathLength) al cambiar de deporte. */
function Court({ sport }: { sport: Sport }) {
  const paths = useMemo(() => linesFor(sport).map(toPath), [sport])
  return (
    <svg className="pz-demo__court" viewBox="0 0 1000 600" aria-hidden="true" focusable="false">
      {/* La key reinicia la animación de trazado al cambiar de deporte. */}
      <g key={sport} className="pz-demo__lines">
        {paths.map((d, i) => (
          <path key={i} d={d} pathLength={1} />
        ))}
      </g>
    </svg>
  )
}

/** Marca la sección como "en pantalla" una sola vez (se latchea: no se rebobina). */
function useSeenOnce<T extends Element>() {
  const ref = useRef<T>(null)
  const [seen, setSeen] = useState(() => typeof IntersectionObserver === 'undefined')
  useEffect(() => {
    if (seen || !ref.current) return
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setSeen(true)
          io.disconnect()
        }
      },
      { threshold: 0.25 },
    )
    io.observe(ref.current)
    return () => io.disconnect()
  }, [seen])
  return [ref, seen] as const
}

/**
 * SCRUM-72 · Sección "1 · Arma tu equipo" de la landing (spec SCRUM-69, dirección Pizarra).
 * Demo local: cero requests y nada se guarda. Con "reducir movimiento", `?reduced=1` o poca
 * altura se ve estática con el mismo contenido y las mismas acciones.
 */
export default function ArmaTuEquipo() {
  const [state, dispatch] = useReducer(demoReducer, INITIAL)
  const [sectionRef, seen] = useSeenOnce<HTMLElement>()
  const reduce = useMediaQuery('(prefers-reduced-motion: reduce)')
  const short = useMediaQuery(`(max-height: ${MIN_MOTION_HEIGHT - 1}px)`)
  const [params] = useSearchParams()
  const isStatic = reduce || short || params.get('reduced') === '1'

  const complete = isComplete(state)
  const initials = initialsOf(state.name)
  const teamName = state.name.trim() || 'Tu equipo'
  const slots = FORMS[state.sport]

  // Medición: una vez por visita (montaje de la sección) cada evento.
  const sentStart = useRef(false)
  const sentDone = useRef(false)
  useEffect(() => {
    if (state.started && !sentStart.current) {
      sentStart.current = true
      track({ name: 'demo_equipo_inicio' })
    }
  }, [state.started])
  useEffect(() => {
    if (complete && !sentDone.current) {
      sentDone.current = true
      track({ name: 'demo_equipo_completada', params: { sport: state.sport } })
    }
  }, [complete, state.sport])

  // Al completar, el foco pasa al resumen (el botón "Sumar" desaparece y no debe perderse el foco).
  const summaryRef = useRef<HTMLHeadingElement>(null)
  const prevComplete = useRef(complete)
  useEffect(() => {
    if (complete && !prevComplete.current) summaryRef.current?.focus()
    prevComplete.current = complete
  }, [complete])
  const nameRef = useRef<HTMLInputElement>(null)

  const count = state.players.length
  const live = complete
    ? `¡Ya tienen equipo! ${teamName}, ${SPORT_LABEL[state.sport].toLowerCase()}, ${count} jugadores.`
    : `${teamName}: ${count} ${count === 1 ? 'jugador' : 'jugadores'}. ${progressText(count)}.`

  return (
    <section
      ref={sectionRef}
      className="pz pz-demo"
      id="arma-tu-equipo"
      aria-labelledby="arma-tu-equipo-titulo"
      data-in={seen ? '' : undefined}
      data-static={isStatic ? '' : undefined}
      data-done={complete ? '' : undefined}
    >
      <div className="pz-demo__inner">
        <header className="pz-demo__head">
          <p className="pz-eyebrow">1 · Arma tu equipo</p>
          <h2 id="arma-tu-equipo-titulo" className="pz-title">
            Pruébalo: <span className="pz-accent">arma tu equipo.</span>
          </h2>
          <p className="pz-body">Ponle nombre, elige el deporte y suma a tus jugadores. Es una prueba: no se guarda nada.</p>
          <a className="pz-demo__skip" href="#empezar">
            Saltar demo
          </a>
        </header>

        <div className="pz-demo__play">
          <div className="pz-demo__controls">
            <label className="pz-demo__label" htmlFor="demo-nombre">
              Nombre de tu equipo
            </label>
            <input
              ref={nameRef}
              id="demo-nombre"
              className="pz-demo__input"
              type="text"
              autoComplete="off"
              maxLength={NAME_MAX}
              placeholder="Ej.: Halcones del Barrio"
              value={state.name}
              onChange={(e) => dispatch({ type: 'name', value: e.target.value })}
            />

            <p className="pz-demo__label" id="demo-deporte">
              Deporte
            </p>
            <div className="pz-sport pz-demo__sport" role="group" aria-labelledby="demo-deporte">
              {SPORTS.map((s) => (
                <button
                  key={s}
                  type="button"
                  className="pz-sport__btn"
                  aria-pressed={state.sport === s}
                  onClick={() => dispatch({ type: 'sport', value: s })}
                >
                  {SPORT_LABEL[s]}
                </button>
              ))}
            </div>

            {complete ? null : (
              <div className="pz-demo__actions">
                <button type="button" className="pz-demo__add" onClick={() => dispatch({ type: 'add' })}>
                  + Sumar jugador
                </button>
                <button type="button" className="pz-demo__example" onClick={() => dispatch({ type: 'example' })}>
                  Completar con ejemplo
                </button>
              </div>
            )}
            <p className="pz-demo__meter">
              <strong>
                {count} {count === 1 ? 'jugador' : 'jugadores'}
              </strong>{' '}
              · {progressText(count)}
            </p>
            <p className="pz-demo__hint">En la app los sumas con el correo de su cuenta Fénix.</p>
          </div>

          <div className="pz-demo__field">
            <Court sport={state.sport} />
            <div className="pz-demo__shield" aria-hidden="true">
              {initials}
            </div>
            <ul className="pz-demo__chips" aria-hidden="true">
              {state.players.map((p, i) => (
                  <li
                    key={p}
                    className="pz-demo__chip"
                    data-captain={i === 0 ? '' : undefined}
                    style={slotPosition(slots[i])}
                  >
                    <span className="pz-demo__chip-in">
                      {p}
                      {i === 0 ? <span className="pz-demo__ribbon">C</span> : null}
                    </span>
                  </li>
              ))}
              {slots.slice(count).map((slot, i) => (
                <li key={`slot-${count + i}`} className="pz-demo__slot" style={slotPosition(slot)} />
              ))}
            </ul>
            {complete ? <p className="pz-stamp pz-demo__stamp" aria-hidden="true">¡YA TIENEN EQUIPO!</p> : null}
          </div>
        </div>

        {/* Plantel en texto real para lectores de pantalla; la cancha es decorativa. */}
        <ul className="pz-demo__sr" aria-label="Plantel de la demo">
          {state.players.map((p, i) => (
            <li key={p}>{i === 0 ? 'Tú, capitán' : `Jugador ${p}`}</li>
          ))}
        </ul>
        <p className="pz-demo__sr" role="status" aria-live="polite">
          {live}
        </p>

        {complete ? (
          <div className="pz-demo__final">
            <article className="pz-demo__card" aria-labelledby="demo-resumen">
              <span className="pz-demo__card-shield" aria-hidden="true">
                {initials}
              </span>
              <div>
                <h3 id="demo-resumen" ref={summaryRef} tabIndex={-1} className="pz-demo__card-name">
                  {teamName}
                </h3>
                <p className="pz-demo__card-meta">
                  {SPORT_LABEL[state.sport]} · {DEMO_TARGET} jugadores · Tú eres el capitán
                </p>
              </div>
            </article>
            <p className="pz-body">Esto fue una prueba. Tu equipo de verdad lo creas en un minuto.</p>
            <div className="pz-ctas">
              <Link
                className="pz-cta pz-cta--primary"
                to={ROUTES.register}
                onClick={() => trackHeroCta('register', 'demo')}
              >
                <span className="pz-cta__face">Crear cuenta y armar el mío</span>
              </Link>
              <Link className="pz-cta pz-cta--secondary" to={ROUTES.login} onClick={() => trackHeroCta('login', 'demo')}>
                <span className="pz-cta__face">Ya tengo cuenta</span>
              </Link>
            </div>
            <button
              type="button"
              className="pz-demo__again"
              onClick={() => {
                dispatch({ type: 'reset' })
                nameRef.current?.focus()
              }}
            >
              Probar de nuevo
            </button>
          </div>
        ) : null}
      </div>
    </section>
  )
}
