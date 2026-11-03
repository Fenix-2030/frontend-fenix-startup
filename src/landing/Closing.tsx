import { Link } from 'react-router-dom'
import { CookieSettingsButton } from '../analytics/ConsentBanner'
import { ROUTES } from '../constants/routes'
import { HeroCta, Logo } from './pizarra/parts'
import './closing.css'

/** Fragmento de cancha pintada en la esquina del cierre (mismo trazo que la cancha del hero). */
function CourtCorner() {
  return (
    <svg className="pz-close__court" aria-hidden="true" focusable="false" width="390" height="260" viewBox="0 0 390 260">
      <circle cx="390" cy="230" r="120" fill="none" strokeWidth="3" className="pz-close__line--yellow" />
      <line x1="270" y1="0" x2="270" y2="260" strokeWidth="3" className="pz-close__line--yellow" />
      <rect x="-40" y="196" width="200" height="90" fill="none" strokeWidth="2" className="pz-close__line--chalk" />
    </svg>
  )
}

/**
 * SCRUM-84 · Cierre de la landing con la identidad del hero "Pizarra" (tokens `--pz-*`,
 * Instrument Sans, mismos CTA). Es el destino de "Saltar intro" (`#empezar`).
 */
export function LandingFinalCta() {
  return (
    <section className="pz pz-close" id="empezar" aria-labelledby="empezar-titulo">
      <CourtCorner />
      <div className="pz-close__inner">
        <p className="pz-eyebrow">Empieza hoy</p>
        <h2 id="empezar-titulo" className="pz-title pz-close__title">
          Tu próximo amistoso <span className="pz-accent">parte con un equipo.</span>
        </h2>
        <p className="pz-body">Crea tu cuenta, arma el plantel y propón el primer partido hoy.</p>
        <div className="pz-ctas">
          <HeroCta kind="register" placement="cierre" />
          <HeroCta kind="login" placement="cierre" />
        </div>
      </div>
    </section>
  )
}

/** Pie: marca, una línea y solo lo que no está justo arriba (UX #8): ingresar y cookies. */
export function LandingFooter() {
  return (
    <footer className="pz pz-foot">
      <div className="pz-foot__inner">
        <Logo />
        <p className="pz-foot__text">Equipos, canchas y partidos amistosos. Hecho en Chile.</p>
        <nav aria-label="Pie de página" className="pz-foot__links">
          <Link to={ROUTES.login}>Inicia sesión</Link>
          <CookieSettingsButton className="pz-foot__cookies" />
        </nav>
      </div>
    </footer>
  )
}
