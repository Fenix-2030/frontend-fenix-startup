import { Link } from 'react-router-dom'
import type { HeroCtaPlacement } from '../../analytics/events'
import { ROUTES } from '../../constants/routes'
import type { SceneCopy } from './content'
import { trackHeroCta } from './tracking'

interface HeroCtaProps {
  kind: 'register' | 'login'
  placement: HeroCtaPlacement
  /** Versión animada: la cara del botón (no el enlace) recibe el imán del motor. */
  magnet?: boolean
}

/** CTA del hero: enlace real a registro/login + evento de medición. */
export function HeroCta({ kind, placement, magnet = false }: HeroCtaProps) {
  const register = kind === 'register'
  return (
    <Link
      className={`pz-cta ${register ? 'pz-cta--primary' : 'pz-cta--secondary'}`}
      to={register ? ROUTES.register : ROUTES.login}
      onClick={() => trackHeroCta(kind, placement)}
    >
      <span className="pz-cta__face" data-fx={magnet ? 'magnet' : undefined}>
        {register ? 'Crear cuenta' : 'Ya tengo cuenta'}
      </span>
    </Link>
  )
}

export function Logo() {
  return (
    <div className="pz-logo">
      <span className="pz-logo__mark" aria-hidden="true" />
      FÉNIX
    </div>
  )
}

/** Título de escena con la parte final en amarillo. */
export function SceneTitle({ scene, level }: { scene: SceneCopy; level: 1 | 2 }) {
  const Tag = level === 1 ? 'h1' : 'h2'
  return (
    <Tag className={level === 1 ? 'pz-title pz-title--1' : 'pz-title'}>
      {scene.title}
      {scene.accent ? (
        <>
          {' '}
          <span className="pz-accent">{scene.accent}</span>
        </>
      ) : null}
    </Tag>
  )
}
