import { motion, useReducedMotion } from 'motion/react'
import type { Variants } from 'motion/react'
import { EASE_OUT } from './motionTokens'

/*
 * Cancha de multicancha vista desde arriba (600 × 380). Cada trazo es un path
 * para que Motion lo "pinte" con pathLength 0 → 1, en el orden en que se pinta
 * una cancha de verdad: contorno, mitad, círculo, áreas y arcos.
 */
const STROKES = [
  { d: 'M20 20 H580 V360 H20 Z', w: 4 },
  { d: 'M300 20 V360', w: 4 },
  { d: 'M300 134 A56 56 0 1 1 300 246 A56 56 0 1 1 300 134', w: 4 },
  { d: 'M20 110 H104 V270 H20', w: 4 },
  { d: 'M580 110 H496 V270 H580', w: 4 },
  { d: 'M104 158 A34 34 0 0 1 104 222', w: 3 },
  { d: 'M496 158 A34 34 0 0 0 496 222', w: 3 },
]

const LINES_START = 0.25
const LINE_STEP = 0.11
const LINE_DURATION = 0.75
/** Momento en que termina de pintarse la cancha; el resto del hero se cuelga de acá. */
const COURT_PAINTED_AT = LINES_START + LINE_STEP * (STROKES.length - 1) + LINE_DURATION * 0.6

const SIDE: Variants = {
  hidden: (dir: number) => ({ opacity: 0, x: dir * 56 }),
  show: { opacity: 1, x: 0 },
}

interface PaintedCourtProps {
  home: string
  away: string
  when: string
}

/** Animación protagonista del hero: la cancha se pinta y los dos equipos se encuentran en el "vs". */
export function PaintedCourt({ home, away, when }: PaintedCourtProps) {
  const reduce = useReducedMotion()

  return (
    <motion.figure
      className="court"
      initial={reduce ? false : 'hidden'}
      animate="show"
      aria-label={`Partido de ejemplo: ${home} contra ${away}, ${when}`}
    >
      <div className="court__field">
        <svg className="court__lines" viewBox="0 0 600 380" aria-hidden="true" focusable="false">
          <rect x="20" y="20" width="560" height="340" className="court__surface" />
          {STROKES.map((s, i) => (
            <motion.path
              key={s.d}
              d={s.d}
              fill="none"
              strokeWidth={s.w}
              strokeLinecap="square"
              className="court__stroke"
              variants={{
                hidden: { pathLength: 0, opacity: 0 },
                show: {
                  pathLength: 1,
                  opacity: 1,
                  transition: {
                    pathLength: { duration: LINE_DURATION, delay: LINES_START + i * LINE_STEP, ease: [0.65, 0, 0.35, 1] },
                    opacity: { duration: 0.01, delay: LINES_START + i * LINE_STEP },
                  },
                },
              }}
            />
          ))}
        </svg>

        <div className="court__teams" aria-hidden="true">
          <motion.div
            className="team-tag team-tag--home"
            custom={-1}
            variants={SIDE}
            transition={{ type: 'spring', stiffness: 260, damping: 26, delay: COURT_PAINTED_AT }}
          >
            <span className="team-tag__caption">Tu equipo</span>
            <span className="team-tag__name">{home}</span>
          </motion.div>

          <motion.span
            className="court__vs"
            variants={{ hidden: { scale: 0, opacity: 0 }, show: { scale: 1, opacity: 1 } }}
            transition={{ type: 'spring', stiffness: 420, damping: 18, delay: COURT_PAINTED_AT + 0.3 }}
          >
            vs
          </motion.span>

          <motion.div
            className="team-tag team-tag--away"
            custom={1}
            variants={SIDE}
            transition={{ type: 'spring', stiffness: 260, damping: 26, delay: COURT_PAINTED_AT + 0.08 }}
          >
            <span className="team-tag__caption">Rival</span>
            <span className="team-tag__name">{away}</span>
          </motion.div>
        </div>
      </div>

      <motion.figcaption
        className="court__when"
        aria-hidden="true"
        variants={{ hidden: { opacity: 0, y: 12 }, show: { opacity: 1, y: 0 } }}
        transition={{ duration: 0.5, delay: COURT_PAINTED_AT + 0.55, ease: EASE_OUT }}
      >
        {when}
      </motion.figcaption>
    </motion.figure>
  )
}
