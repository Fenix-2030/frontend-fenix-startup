import '@fontsource/instrument-sans/latin-400.css'
import '@fontsource/instrument-sans/latin-600.css'
import '@fontsource/instrument-sans/latin-700.css'
import '../../styles/pizarraTokens.css'
import '../canchas/canchas.css'
import '../desafios/lanzar.css'
import './auth.css'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ROUTES } from '../../constants/routes'
import { useMotionMode } from '../canchas/useMotionMode'

const AUTH_TITLE_ID = 'auth-title'

interface AuthLayoutProps {
  title: string
  /** Pie de la columna: enlace para cambiar entre entrar y crear cuenta. */
  footer: ReactNode
  children: ReactNode
}

/**
 * SCRUM-132 · Columna única de Pizarra (440 px sobre carbón) que comparten Login y Registro.
 * Solo layout: el formulario, la validación y la auth viven en cada página.
 */
export function AuthLayout({ title, footer, children }: AuthLayoutProps) {
  const mode = useMotionMode()
  return (
    <main className="pz-app pzc pzl" data-mode={mode}>
      <section className="pzc-detail pza-col" aria-labelledby={AUTH_TITLE_ID}>
        <Link to={ROUTES.home} className="pzc-back">
          <span aria-hidden="true">←</span> Inicio
        </Link>
        <div className="pza-head">
          <p className="pzc-eyebrow pzc-detail__eyebrow">Fénix</p>
          <h1 id={AUTH_TITLE_ID} className="pzl-title">
            {title}
          </h1>
          <p className="pzc-muted">Equipos, canchas y partidos amistosos.</p>
        </div>
        <div className="pzl-panel">
          {children}
          <p className="pzc-muted pza-switch">{footer}</p>
        </div>
      </section>
    </main>
  )
}

export function AuthGeneralError({ message }: { message: string | null }) {
  if (!message) return null
  return (
    <div role="alert" className="pzl-alert">
      <p className="pzl-alert__text">{message}</p>
    </div>
  )
}
