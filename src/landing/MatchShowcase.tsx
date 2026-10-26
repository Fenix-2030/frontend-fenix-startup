import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion, useInView } from 'motion/react'
import { Reveal } from './motionParts'
import { EASE_OUT, SPRING } from './motionTokens'

type DemoStatus = 'propuesto' | 'confirmado'

const STATUS: Record<DemoStatus, { label: string; className: string }> = {
  propuesto: { label: 'Propuesto', className: 'chip chip--linea' },
  confirmado: { label: 'Confirmado', className: 'chip chip--pasto' },
}

/**
 * Tarjeta de partido de ejemplo: al entrar en pantalla, el capitán rival
 * "toca" Aceptar y la propuesta pasa a Confirmado. Se puede repetir.
 */
function MatchDemo() {
  const ref = useRef<HTMLDivElement>(null)
  const inView = useInView(ref, { once: true, amount: 0.6 })
  const [status, setStatus] = useState<DemoStatus>('propuesto')
  const [pressing, setPressing] = useState(false)
  const [run, setRun] = useState(0)

  useEffect(() => {
    if (!inView) return undefined
    const t1 = setTimeout(() => setPressing(true), 1400)
    const t2 = setTimeout(() => {
      setPressing(false)
      setStatus('confirmado')
    }, 1650)
    return () => {
      clearTimeout(t1)
      clearTimeout(t2)
    }
  }, [inView, run])

  const confirmed = status === 'confirmado'

  function replay() {
    setStatus('propuesto')
    setRun((n) => n + 1)
  }

  return (
    <div className="demo" ref={ref}>
      <motion.article layout transition={SPRING} className="match-card" aria-label="Partido de ejemplo">
        <motion.div layout="position" className="match-card__top">
          <span className="match-card__when">Sáb 7 nov · 19:00</span>
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.span
              key={status}
              className={STATUS[status].className}
              initial={{ opacity: 0, scale: 0.6 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.6 }}
              transition={SPRING}
            >
              {STATUS[status].label}
            </motion.span>
          </AnimatePresence>
        </motion.div>

        <motion.div layout="position" className="matchup">
          <span className="matchup__line" aria-hidden="true" />
          <p className="matchup__names">
            <span className="matchup__name">Halcones del Barrio</span>{' '}
            <span className="matchup__vs">vs</span>{' '}
            <span className="matchup__name matchup__name--mine">
              Deportivo Ñuñoa<span className="sr-only"> (tu equipo)</span>
            </span>
          </p>
          <p className="matchup__captions">
            <span>Propone</span>
            <span />
            <span>Rival · tu equipo</span>
          </p>
        </motion.div>

        <motion.p layout="position" className="match-card__venue">
          Cancha 2 · Complejo Los Aromos, Ñuñoa
        </motion.p>

        <AnimatePresence mode="popLayout" initial={false}>
          {confirmed ? (
            <motion.p
              key="ok"
              className="match-card__done"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.4, ease: EASE_OUT, delay: 0.1 }}
            >
              Partido confirmado. Aparece en Próximos para los dos equipos.
            </motion.p>
          ) : (
            <motion.div
              key="actions"
              className="match-card__actions"
              aria-hidden="true"
              exit={{ opacity: 0, scale: 0.96 }}
              transition={{ duration: 0.2 }}
            >
              {/* Botones de muestra: no son interactivos (fuera del foco y de lectores). */}
              <span className="btn btn--danger">Rechazar</span>
              <motion.span
                className="btn btn--primary"
                animate={{ scale: pressing ? 0.92 : 1 }}
                transition={{ type: 'spring', stiffness: 600, damping: 20 }}
              >
                Aceptar
              </motion.span>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.article>

      <p className="demo__note">
        <span>Ejemplo</span>
        <button type="button" className="btn btn--link" disabled={!confirmed} onClick={replay}>
          Ver de nuevo
        </button>
      </p>
    </div>
  )
}

export function LandingMatchShowcase() {
  return (
    <section className="band band--losa" aria-labelledby="partido-titulo">
      <div className="wrap showcase">
        <div className="showcase__copy">
          <Reveal as="p" className="eyebrow eyebrow--dark">
            Partidos
          </Reveal>
          <Reveal as="h2" id="partido-titulo" className="section-title" delay={0.05}>
            Cada partido en una tarjeta clara
          </Reveal>
          <ul className="points">
            <Reveal as="li" delay={0.1}>
              Las propuestas que recibes te esperan en <strong>Recibidos</strong>. Las aceptas o las rechazas con un toque.
            </Reveal>
            <Reveal as="li" delay={0.16}>
              Ves quién propone, quién es el rival, la cancha y la hora, sin abrir otra pantalla.
            </Reveal>
            <Reveal as="li" delay={0.22}>
              El estado siempre dice qué pasa: <span className="chip chip--linea">Propuesto</span>{' '}
              <span className="chip chip--pasto">Confirmado</span> <span className="chip chip--tiza">Rechazado</span>{' '}
              <span className="chip chip--cono">Cancelado</span>
            </Reveal>
          </ul>
        </div>
        <Reveal y={32}>
          <MatchDemo />
        </Reveal>
      </div>
    </section>
  )
}
