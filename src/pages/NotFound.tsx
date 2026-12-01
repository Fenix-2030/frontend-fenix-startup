import { Link } from 'react-router-dom'
import { usePageMeta } from '../hooks/usePageMeta'
import { ROUTES } from '../constants/routes'
import '../styles/pizarraTokens.css'
import '../features/canchas/canchas.css'
import './not-found.css'

export function NotFound() {
  usePageMeta({
    path: '/404',
    title: 'Página no encontrada · Fénix',
    description: 'La página que buscas no existe. Vuelve al inicio de Fénix.',
  })

  return (
    <main className="pz-app pzc pzn-not-found" aria-labelledby="not-found-title">
      <section className="pzn-not-found__content">
        <p className="pzc-eyebrow">Fuera de juego</p>
        <div className="pzn-not-found__code" aria-hidden="true">
          <span>4</span>
          <span className="pzn-not-found__ball">0</span>
          <span>4</span>
        </div>
        <h1 id="not-found-title" className="pzn-not-found__title">
          Esta página no existe
        </h1>
        <p className="pzn-not-found__lead">
          El enlace cambió o la dirección no está en el mapa.
        </p>
        <Link to={ROUTES.home} className="pzc-cta pzn-not-found__action">
          Ir al inicio
        </Link>
      </section>
    </main>
  )
}
