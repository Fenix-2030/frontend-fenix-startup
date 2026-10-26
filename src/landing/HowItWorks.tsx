import { useRef } from 'react'
import type { ComponentType } from 'react'
import { motion, useScroll, useSpring } from 'motion/react'
import { Reveal } from './motionParts'

function TeamsIcon() {
  return (
    <svg aria-hidden="true" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <circle cx="9" cy="8" r="3" />
      <circle cx="17" cy="9" r="2.5" />
      <path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6M14 20c0-2.5 1.3-4.5 3-4.5s3.5 2 3.5 4.5" />
    </svg>
  )
}

function CourtIcon() {
  return (
    <svg aria-hidden="true" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <rect x="3" y="5" width="18" height="14" rx="1" />
      <line x1="12" y1="5" x2="12" y2="19" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  )
}

function CalendarIcon() {
  return (
    <svg aria-hidden="true" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <rect x="4" y="5" width="16" height="15" rx="1" />
      <line x1="4" y1="10" x2="20" y2="10" />
      <line x1="9" y1="3" x2="9" y2="7" />
      <line x1="15" y1="3" x2="15" y2="7" />
    </svg>
  )
}

const STEPS: { icon: ComponentType; title: string; text: string }[] = [
  {
    icon: TeamsIcon,
    title: 'Arma tu equipo',
    text: 'Crea el equipo, elige el deporte e invita a tus jugadores con su correo. Tú quedas como capitán y puedes traspasar la capitanía cuando quieras.',
  },
  {
    icon: CourtIcon,
    title: 'Encuentra cancha',
    text: 'Busca canchas por comuna y deporte, con dirección y fotos. Si tu cancha no está, la registras en un par de pasos.',
  },
  {
    icon: CalendarIcon,
    title: 'Propón el partido',
    text: 'Elige rival, fecha, hora y cancha. El otro capitán recibe la propuesta en su bandeja y la acepta o la rechaza.',
  },
]

export function LandingHowItWorks() {
  const ref = useRef<HTMLDivElement>(null)
  // La línea que une los pasos se pinta a medida que la sección cruza la pantalla.
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start 0.75', 'end 0.55'] })
  const progress = useSpring(scrollYProgress, { stiffness: 200, damping: 40, restDelta: 0.001 })

  return (
    <section className="band band--superficie" id="como-funciona" aria-labelledby="como-funciona-titulo">
      <div className="wrap">
        <Reveal as="header" className="section-head">
          <p className="eyebrow eyebrow--dark">Cómo funciona</p>
          <h2 id="como-funciona-titulo" className="section-title">
            Del grupo de WhatsApp a un partido confirmado
          </h2>
        </Reveal>

        <div className="steps" ref={ref}>
          <div className="steps__track" aria-hidden="true">
            <motion.span className="steps__paint steps__paint--x" style={{ scaleX: progress }} />
            <motion.span className="steps__paint steps__paint--y" style={{ scaleY: progress }} />
          </div>
          <ol className="steps__list">
            {STEPS.map((step, i) => (
              <Reveal as="li" key={step.title} className="step" delay={i * 0.08}>
                <span className="step__marker" aria-hidden="true">
                  {i + 1}
                </span>
                <div className="step__body">
                  <span className="step__icon">
                    <step.icon />
                  </span>
                  <h3 className="step__title">{step.title}</h3>
                  <p className="step__text">{step.text}</p>
                </div>
              </Reveal>
            ))}
          </ol>
        </div>
      </div>
    </section>
  )
}
