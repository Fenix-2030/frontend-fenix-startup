import { motion, useReducedMotion } from 'motion/react'
import { Link } from 'react-router-dom'
import { ROUTES } from '../constants/routes'
import { PaintedCourt } from './PaintedCourt'
import { SplitText } from './motionParts'
import { EASE_OUT, PRESS } from './motionTokens'

const MotionLink = motion.create(Link)

const list = { show: { transition: { staggerChildren: 0.08, delayChildren: 0.1 } } }
const item = {
  hidden: { opacity: 0, y: 20 },
  show: { opacity: 1, y: 0, transition: { duration: 0.6, ease: EASE_OUT } },
}

export function LandingHero() {
  const reduce = useReducedMotion()
  return (
    <header className="band band--asfalto hero">
      <div className="wrap">
        <nav className="nav" aria-label="Principal">
          <Link className="wordmark" to={ROUTES.home} aria-label="Fénix, inicio">
            Fénix
          </Link>
          <div className="nav__actions">
            <a className="nav__link nav__link--anchor" href="#como-funciona">
              Cómo funciona
            </a>
            <Link className="nav__link" to={ROUTES.login}>
              Inicia sesión
            </Link>
          </div>
        </nav>

        <div className="hero__grid">
          <motion.div className="hero__copy" variants={list} initial={reduce ? false : 'hidden'} animate="show">
            <motion.p className="eyebrow" variants={item}>
              Fútbol y básquetbol amateur
            </motion.p>
            <motion.h1 className="hero__title" variants={list}>
              <SplitText text="Arma tu equipo, encuentra cancha y rival." />
            </motion.h1>
            <motion.p className="hero__lead" variants={item}>
              Organiza tu plantel, busca canchas por comuna y propón partidos amistosos a otros equipos. El otro capitán
              acepta y el partido queda confirmado.
            </motion.p>
            <motion.div className="hero__ctas" variants={item}>
              <MotionLink className="btn btn--primary btn--lg" to={ROUTES.register} {...PRESS}>
                Crear cuenta
              </MotionLink>
              <Link className="btn btn--link-dark" to={ROUTES.login}>
                Ya tengo cuenta
              </Link>
            </motion.div>
          </motion.div>

          <PaintedCourt home="Halcones del Barrio" away="Deportivo Ñuñoa" when="Sábado 19:00 · Cancha 2" />
        </div>
      </div>
    </header>
  )
}
