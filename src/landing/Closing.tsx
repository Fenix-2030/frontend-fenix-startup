import { motion } from 'motion/react'
import { Link } from 'react-router-dom'
import { CookieSettingsButton } from '../analytics/ConsentBanner'
import { ROUTES } from '../constants/routes'
import { Reveal } from './motionParts'
import { PRESS } from './motionTokens'

const MotionLink = motion.create(Link)

/** Fragmento de cancha pintada en la esquina de la banda (mismo motivo que la app). */
function CourtCorner() {
  return (
    <svg className="corner-lines" aria-hidden="true" focusable="false" width="390" height="260" viewBox="0 0 390 260">
      <circle cx="390" cy="230" r="120" fill="none" strokeWidth="3" className="corner-lines__yellow" />
      <line x1="270" y1="0" x2="270" y2="260" strokeWidth="3" className="corner-lines__yellow" />
      <rect x="-40" y="196" width="200" height="90" fill="none" strokeWidth="2" className="corner-lines__white" />
    </svg>
  )
}

export function LandingFinalCta() {
  return (
    <section className="band band--asfalto final" id="empezar" aria-labelledby="empezar-titulo">
      <CourtCorner />
      <div className="wrap final__inner">
        <Reveal as="h2" id="empezar-titulo" className="final__title">
          Tu próximo amistoso parte con un equipo
        </Reveal>
        <Reveal as="p" className="final__lead" delay={0.06}>
          Crea tu cuenta, arma el plantel y propón el primer partido hoy.
        </Reveal>
        <Reveal className="hero__ctas" delay={0.12}>
          <MotionLink className="btn btn--primary btn--lg" to={ROUTES.register} {...PRESS}>
            Crear cuenta
          </MotionLink>
          <Link className="btn btn--link-dark" to={ROUTES.login}>
            Ya tengo cuenta
          </Link>
        </Reveal>
      </div>
    </section>
  )
}

export function LandingFooter() {
  return (
    <footer className="band band--losa footer">
      <div className="wrap footer__inner">
        <p className="footer__brand">Fénix</p>
        <p className="footer__text">Equipos, canchas y partidos amistosos. Hecho en Chile.</p>
        <nav aria-label="Pie de página" className="footer__links">
          <a href="#como-funciona">Cómo funciona</a>
          <Link to={ROUTES.login}>Inicia sesión</Link>
          <Link to={ROUTES.register}>Crear cuenta</Link>
          <CookieSettingsButton className="footer__cookies" />
        </nav>
      </div>
    </footer>
  )
}
