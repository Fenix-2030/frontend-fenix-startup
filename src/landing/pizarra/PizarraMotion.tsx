import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import {
  AWAY_TEAM,
  BENCH,
  HOME_TEAM,
  MATCH_DETAILS,
  NAV_LABELS,
  PLAYERS,
  RIVALS,
  RIVALS_BY_RELEVANCE,
  SCENES,
  SKIP_TARGET,
  STARTERS,
  commonLabel,
} from './content'
import { COMUNAS, GEO_H, GEO_W, comunaName, nameLength } from './comunasGeo'
import { mount } from './engine'
import type { EngineHandle, Sport } from './engine'
import { HeroCta, Logo, SceneTitle } from './parts'

const SPORTS: { id: Sport; label: string }[] = [
  { id: 'futbol', label: 'Fútbol' },
  { id: 'basket', label: 'Básquet' },
]

/** B4: los CTA de la escena final (y el de la cabecera) arrancan sin foco posible; el motor los libera al verse. */
const startInert = (el: HTMLElement | null) => {
  el?.setAttribute('inert', '')
}

function Chip({ initials, bench, captain }: { initials: string; bench?: boolean; captain?: boolean }) {
  return (
    <div className="pz-chip" data-fx="chip">
      <div className={`pz-chip__in${bench ? ' pz-chip__in--bench' : ''}${captain ? ' pz-chip__in--captain' : ''}`} data-fx="chip-in">
        {initials}
        <div className="pz-chip__eye" data-fx="chip-eye">
          <div className="pz-chip__pupil" />
        </div>
        {captain ? <div className="pz-chip__badge">C</div> : null}
      </div>
    </div>
  )
}

function TeamCard({ side }: { side: 'a' | 'b' }) {
  const a = side === 'a'
  const team = a ? HOME_TEAM : AWAY_TEAM
  return (
    <div className="pz-card" data-fx={a ? 'card-a' : 'card-b'}>
      <div className="pz-card__kicker">{a ? 'TU EQUIPO' : 'RIVAL'}</div>
      <div className="pz-card__team">
        <div className={`pz-card__crest pz-card__crest--${side}`}>{team.initials}</div>
        <div className="pz-card__names">
          <div className="pz-card__name">{team.name}</div>
          <div className="pz-card__meta">
            {team.comuna} · {a ? PLAYERS : AWAY_TEAM.players} jugadores
          </div>
        </div>
      </div>
      <div className="pz-card__minis">
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className={`pz-card__mini pz-card__mini--${side}`} data-fx="mini" />
        ))}
      </div>
      <div className="pz-card__status">
        {a ? (
          <>
            <span data-fx="sent">Propuesta enviada</span>
            <span className="pz-card__status-ok" data-fx="done">
              Partido confirmado ✓
            </span>
          </>
        ) : (
          <>
            <span data-fx="pending">Esperando respuesta…</span>
            <span className="pz-card__status-ok" data-fx="ok">
              Aceptó el partido ✓
            </span>
          </>
        )}
      </div>
    </div>
  )
}

/**
 * SCRUM-204: mapa de la escena 2 con la forma real de las comunas (antes, grilla de fichas). El motor
 * lo ubica y escala (`layout`), dibuja cada contorno desde "tu comuna" hacia afuera (`frame`) y
 * oculta los nombres que no caben. Decorativo, como el resto de la ilustración.
 */
function ComunasMap() {
  return (
    <svg className="pz-geo" data-fx="geo" data-w={GEO_W} data-h={GEO_H} viewBox={`0 0 ${GEO_W} ${GEO_H}`} aria-hidden="true">
      {COMUNAS.map((c) => (
        <g
          key={comunaName(c)}
          className={`pz-geo__shape${c.own ? ' pz-geo__shape--own' : ''}`}
          data-fx="shape"
          data-x={c.x}
          data-y={c.y}
          data-s={c.s}
          data-n={nameLength(c)}
          data-home={c.home ? '1' : undefined}
        >
          <path pathLength={1} d={c.d} />
          <text y={c.y}>
            {c.lines.map((line, i) => (
              <tspan key={line} x={c.x} dy={c.lines.length === 1 ? '.35em' : i === 0 ? '-.25em' : '1.05em'}>
                {line}
              </tspan>
            ))}
          </text>
        </g>
      ))}
    </svg>
  )
}

/** Ilustración animada: decorativa por completo (B3), el texto de las escenas la explica. */
function Illustration() {
  return (
    <div className="pz-area" data-fx="area" aria-hidden="true">
      <div className="pz-map" data-fx="map">
        <ComunasMap />
        <svg className="pz-map__lines">
          <line data-fx="link" pathLength={1} className="pz-map__link" />
        </svg>
        <div className="pz-home" data-fx="home">
          <div className="pz-home__dot" />
          <div className="pz-home__label">
            Tú<span className="pz-home__team"> · {HOME_TEAM.name}</span>
          </div>
        </div>
        {RIVALS.map((rv) => (
          <div
            key={rv.name}
            className={`pz-pin${rv.hl ? ' pz-pin--hl' : ''}`}
            data-fx="pin"
            data-gx={rv.gx}
            data-gy={rv.gy}
            data-hl={rv.hl ? '' : undefined}
          >
            {rv.hl ? <div className="pz-pin__ring" data-fx="ring" /> : null}
            <div className="pz-pin__dot" data-fx="pin-dot" />
            <div className={`pz-pin__label${rv.labelLeft ? ' pz-pin__label--left' : ''}`} data-fx="pin-label">
              <div className="pz-pin__name">{rv.name}</div>
              <div className="pz-pin__common">{commonLabel(rv.common)}</div>
            </div>
          </div>
        ))}
        {/* A3: en compacto los rivales van en lista (mismo orden de aparición que los pins). */}
        <div className="pz-rivals" data-fx="rivals">
          {RIVALS.map((rv) => (
            <div key={rv.name} className={`pz-rival${rv.hl ? ' pz-rival--hl' : ''}`} data-fx="rival" style={{ order: RIVALS_BY_RELEVANCE.indexOf(rv) }}>
              <span className="pz-rival__name">{rv.name}</span>
              <span className="pz-rival__common">{commonLabel(rv.common)}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="pz-field" data-fx="field">
        <svg className="pz-field__lines" data-fx="svg" />
        <div className="pz-field__vs" data-fx="field-vs">
          vs
        </div>
        <div className="pz-counter" data-fx="counter">
          <b className="pz-counter__n" data-fx="count">
            0
          </b>
          <span className="pz-counter__label">jugadores</span>
        </div>
        {STARTERS.map((s, i) => (
          <Chip key={s} initials={s} captain={i === 0} />
        ))}
        {BENCH.map((s) => (
          <Chip key={s} initials={s} bench />
        ))}
        <div className="pz-slot" data-fx="slot">
          +
        </div>
        <div className="pz-slot" data-fx="slot">
          +
        </div>
      </div>

      <TeamCard side="a" />
      <TeamCard side="b" />
      <div className="pz-pulse" data-fx="pulse" />
      <div className="pz-vsdisc" data-fx="vsdisc">
        vs
      </div>
      <div className="pz-details" data-fx="details">
        {MATCH_DETAILS.map((d) => (
          <div key={d.label} className="pz-detail" data-fx="detail">
            <div className="pz-detail__label">{d.label}</div>
            <div className="pz-detail__value">{d.value}</div>
          </div>
        ))}
      </div>
      <div className="pz-stamp" data-fx="stamp">
        CONFIRMADO ✓
      </div>
    </div>
  )
}

/** Versión animada del hero (track de scroll + motor imperativo). */
export function PizarraMotion({ onProgress }: { onProgress: (p: number) => void }) {
  const rootRef = useRef<HTMLElement>(null)
  const engineRef = useRef<EngineHandle | null>(null)
  const [sport, setSport] = useState<Sport>('futbol')
  const hintId = useId()

  // Layout effect: el motor mide y ubica todo antes del primer pintado (sin salto de layout).
  useLayoutEffect(() => {
    const root = rootRef.current
    if (!root) return
    const engine = mount(root, { sport: 'futbol', onProgress })
    engineRef.current = engine
    return () => {
      engine.destroy()
      engineRef.current = null
    }
  }, [onProgress])

  useEffect(() => {
    engineRef.current?.setSport(sport)
  }, [sport])

  return (
    <section className="pz pz--motion" ref={rootRef} aria-label="Presentación de Fénix">
      <div className="pz-track" data-fx="track">
        <div className="pz-stage" data-fx="stage">
          {/* A4: en mobile, "Saltar intro" y "Crear cuenta" quedan fijos abajo todo el recorrido. */}
          <div className="pz-dock" data-fx="dock">
            <a className="pz-skip" href={SKIP_TARGET} data-fx="skip">
              Saltar intro
            </a>
            <HeroCta kind="register" placement="barra" />
          </div>

          <header className="pz-header">
            <Logo />
            <div className="pz-header__end">
              <a className="pz-skip pz-skip--header" href={SKIP_TARGET} data-fx="skip">
                Saltar intro
              </a>
              {/* SCRUM-84 (UX #6): en desktop, "Crear cuenta" en la cabecera mientras no se ve ningún CTA de escena. */}
              <div className="pz-head-cta" data-fx="head-cta" data-off="" ref={startInert}>
                <HeroCta kind="register" placement="cabecera" />
              </div>
              <div className="pz-sport" role="group" aria-label="Deporte">
                {SPORTS.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    className="pz-sport__btn"
                    aria-pressed={sport === s.id}
                    aria-describedby={hintId}
                    onClick={() => setSport(s.id)}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
              <span id={hintId} className="sr-only" hidden>
                Cambia la ilustración
              </span>
            </div>
          </header>

          {/* B3: las 4 escenas siempre están en el árbol de accesibilidad, en orden. */}
          <div className="pz-text" data-fx="text">
            {SCENES.map((scene, i) => (
              <div key={scene.eyebrow} className="pz-cap" data-fx="cap" data-s={i}>
                <p className="pz-eyebrow">{scene.eyebrow}</p>
                <SceneTitle scene={scene} level={i === 0 ? 1 : 2} />
                {i === 3 ? (
                  <div className="pz-late" data-fx="late">
                    <p className="pz-body">{scene.body}</p>
                    <div className="pz-ctas" data-fx="ctas" ref={startInert}>
                      <HeroCta kind="register" placement="final" magnet />
                      <HeroCta kind="login" placement="final" magnet />
                    </div>
                  </div>
                ) : (
                  <>
                    <p className="pz-body">{scene.body}</p>
                    {i === 0 ? (
                      <div className="pz-ctas" data-fx="ctas">
                        <HeroCta kind="register" placement="inicio" magnet />
                        <HeroCta kind="login" placement="inicio" magnet />
                      </div>
                    ) : null}
                  </>
                )}
              </div>
            ))}
          </div>

          <Illustration />

          <nav className="pz-nav" data-fx="nav" aria-label="Escenas">
            {NAV_LABELS.map((label, i) => (
              <button key={label} type="button" className="pz-prog" data-fx="prog" data-s={i} aria-current={i === 0 ? 'step' : undefined}>
                <span className="pz-prog__label">
                  <span className="pz-prog__num">0{i + 1}</span> {label}
                </span>
                <span className="pz-prog__bar">
                  <span className="pz-prog__fill" data-fx="prog-fill" />
                </span>
              </button>
            ))}
          </nav>
        </div>
      </div>

      <div className="pz-cursor" aria-hidden="true">
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="pz-trail" data-fx="trail" />
        ))}
        <div className="pz-ball" data-fx="ball">
          <div className="pz-ball__futbol" data-fx="ball-futbol">
            <i className="pz-ball__patch pz-ball__patch--c" />
            <i className="pz-ball__patch pz-ball__patch--l" />
            <i className="pz-ball__patch pz-ball__patch--r" />
            <i className="pz-ball__patch pz-ball__patch--t" />
          </div>
          <div className="pz-ball__basket" data-fx="ball-basket">
            <i className="pz-ball__seam pz-ball__seam--v" />
            <i className="pz-ball__seam pz-ball__seam--h" />
          </div>
        </div>
      </div>
    </section>
  )
}
