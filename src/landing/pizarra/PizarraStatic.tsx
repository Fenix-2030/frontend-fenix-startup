import { useEffect, useRef } from 'react'
import { AWAY_TEAM, BENCH, HOME_TEAM, MATCH_DETAILS, PLAYERS, RIVALS_BY_RELEVANCE, SCENES, commonLabel } from './content'
import { HeroCta, Logo, SceneTitle } from './parts'

/**
 * Posiciones de la formación en la cancha estática (% del ancho / alto; la cancha es 5:3).
 * SCRUM-86 (AC-3): arquero, dos defensas y dos delanteros abiertos, para que ninguna ficha toque
 * el "vs" del círculo central (antes "TF" quedaba encima) ni a otra ficha. Lo cubre un test.
 */
const STATIC_FORMATION = [
  { id: 'JP', x: 8, y: 50 },
  { id: 'CR', x: 19, y: 26 },
  { id: 'SA', x: 19, y: 74 },
  { id: 'MV', x: 34, y: 32, captain: true },
  { id: 'TF', x: 34, y: 68 },
]
/** Diámetros (% del ancho de la cancha) de las fichas y del "vs" central. */
const STATIC_CHIP_W = 13
const STATIC_VS_W = 17

/**
 * Versión estática del hero (SPEC §9): "reducir movimiento" o pantallas de
 * poca altura (A3, landscape de teléfono). Sin track, sin sticky, sin motor.
 */
export function PizarraStatic({ onProgress }: { onProgress: (p: number) => void }) {
  const rootRef = useRef<HTMLElement>(null)

  // Profundidad del recorrido: cada sección vista suma 25 %.
  useEffect(() => {
    const root = rootRef.current
    if (!root || typeof IntersectionObserver !== 'function') return
    const sections = Array.from(root.querySelectorAll<HTMLElement>('[data-step]'))
    const io = new IntersectionObserver(
      (entries) => {
        for (const en of entries) {
          if (en.isIntersecting) onProgress((Number((en.target as HTMLElement).dataset.step) + 1) / sections.length)
        }
      },
      { threshold: 0.4 },
    )
    sections.forEach((s) => io.observe(s))
    return () => io.disconnect()
  }, [onProgress])

  const [s1, s2, s3, s4] = SCENES
  return (
    <section className="pz pz--static" ref={rootRef} aria-label="Presentación de Fénix">
      <header className="pz-header pz-header--static">
        <Logo />
      </header>

      <section className="pz-sec pz-sec--first" data-step={0}>
        <div>
          <p className="pz-eyebrow">01 — Arma tu equipo</p>
          <SceneTitle scene={s1} level={1} />
          <p className="pz-body">{s1.body}</p>
          <div className="pz-ctas">
            <HeroCta kind="register" placement="inicio" />
            <HeroCta kind="login" placement="inicio" />
          </div>
        </div>
        <div aria-hidden="true">
          <div className="pz-scourt">
            <div className="pz-scourt__mid" />
            <div className="pz-scourt__vs" style={{ width: `${STATIC_VS_W}%` }}>
              vs
            </div>
            {STATIC_FORMATION.map((c) => (
              <div
                key={c.id}
                className={`pz-scourt__chip${c.captain ? ' pz-scourt__chip--captain' : ''}`}
                style={{ left: `${c.x}%`, top: `${c.y}%`, width: `${STATIC_CHIP_W}%` }}
              >
                {c.id}
              </div>
            ))}
          </div>
          <div className="pz-sroster">
            <div className="pz-sroster__count">
              <b>{PLAYERS}</b> <span>jugadores · capitán: MV</span>
            </div>
            <div className="pz-sroster__bench">
              {BENCH.map((b) => (
                <div key={b} className="pz-sroster__chip">
                  {b}
                </div>
              ))}
              <div className="pz-sroster__slot">+</div>
              <div className="pz-sroster__slot">+</div>
            </div>
          </div>
        </div>
      </section>

      <section className="pz-sec" data-step={1}>
        <div>
          <p className="pz-eyebrow">{s2.eyebrow}</p>
          <SceneTitle scene={s2} level={2} />
          <p className="pz-body">{s2.body}</p>
        </div>
        <ul className="pz-slist" aria-label="Rivales de ejemplo">
          {RIVALS_BY_RELEVANCE.map((rv) => (
            <li key={rv.name} className={`pz-slist__item${rv.hl ? ' pz-slist__item--hl' : ''}`}>
              <b>{rv.name}</b>
              <span>{commonLabel(rv.common)}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="pz-sec" data-step={2}>
        <div>
          <p className="pz-eyebrow">{s3.eyebrow}</p>
          <SceneTitle scene={s3} level={2} />
          <p className="pz-body">{s3.body}</p>
        </div>
        <div aria-hidden="true">
          <div className="pz-svs">
            <div className="pz-scard">
              <div className="pz-card__kicker">TU EQUIPO</div>
              <div className="pz-scard__name">{HOME_TEAM.name}</div>
              <div className="pz-card__meta">
                {HOME_TEAM.comuna} · {PLAYERS} jugadores
              </div>
            </div>
            <div className="pz-svs__disc">vs</div>
            <div className="pz-scard">
              <div className="pz-card__kicker">RIVAL</div>
              <div className="pz-scard__name">{AWAY_TEAM.name}</div>
              <div className="pz-card__meta">
                {AWAY_TEAM.comuna} · {AWAY_TEAM.players} jugadores
              </div>
            </div>
          </div>
          <div className="pz-sdetails">
            {MATCH_DETAILS.map((d) => (
              <div key={d.label} className="pz-detail">
                <div className="pz-detail__label">{d.label}</div>
                <div className="pz-detail__value">{d.value}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="pz-sec pz-sec--last" data-step={3}>
        <div>
          <p className="pz-eyebrow">{s4.eyebrow}</p>
          <SceneTitle scene={s4} level={2} />
          <p className="pz-body">{s4.body}</p>
          <div className="pz-ctas">
            <HeroCta kind="register" placement="final" />
            <HeroCta kind="login" placement="final" />
          </div>
        </div>
        <div className="pz-sdone" aria-hidden="true">
          <div className="pz-scard">
            <div className="pz-card__kicker">TU EQUIPO</div>
            <div className="pz-scard__name">{HOME_TEAM.name}</div>
            <div className="pz-card__meta">
              {MATCH_DETAILS[1].value} · {MATCH_DETAILS[2].value}
            </div>
          </div>
          <div className="pz-scard">
            <div className="pz-card__kicker">RIVAL</div>
            <div className="pz-scard__name">{AWAY_TEAM.name}</div>
            <div className="pz-card__meta pz-card__meta--ok">Aceptó el partido ✓</div>
          </div>
          <div className="pz-stamp pz-stamp--static">CONFIRMADO ✓</div>
        </div>
      </section>
    </section>
  )
}
