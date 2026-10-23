import type { ReactNode, Ref } from 'react'
import { Link, useInRouterContext } from 'react-router-dom'
import { ROUTES } from '../../constants/routes'
import { CourtLines } from './CourtLines'
import { PAGE_WIDTH } from './styles'
import type { PageWidth } from './styles'

export interface CourtHeaderProps {
  /** Título de la pantalla (h1). Sin título la banda muestra solo la navegación. */
  title?: ReactNode
  titleId?: string
  titleRef?: Ref<HTMLHeadingElement>
  /** Link de vuelta (sin flecha "→"; chevron decorativo). Sin back se muestra la marca. */
  back?: { to: string; label: string }
  /** Contenido a la derecha de la fila de navegación (estado, avatar…). */
  aside?: ReactNode
  /** Línea secundaria bajo el título (texto borde sobre asfalto, 8.99:1). */
  subtitle?: ReactNode
  /** Contenido extra dentro de la banda (bajo el título). */
  children?: ReactNode
  width?: PageWidth
  /** Espacio extra abajo para que la primera card "pise" la banda. */
  overlap?: boolean
  /** Fragmento de líneas pintadas (por default sí). */
  lines?: boolean
}

export function BackLink({ to, label }: { to: string; label: string }) {
  if (!useInRouterContext()) {
    return null
  }
  return (
    <Link
      to={to}
      className="-ml-1 inline-flex min-h-11 items-center gap-1 rounded-cancha px-1 font-semibold text-white hover:text-linea"
    >
      <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.25" className="h-4 w-4">
        <path d="m12.5 4.5-5.5 5.5 5.5 5.5" />
      </svg>
      {label}
    </Link>
  )
}

export function BrandLink() {
  // Fuera de un router (p. ej. un formulario renderizado suelto en tests) la marca va sin link.
  if (!useInRouterContext()) {
    return <span className="text-t2 titulo-ancho text-white">Fénix</span>
  }
  return (
    <Link
      to={ROUTES.home}
      className="-ml-1 inline-flex min-h-11 items-center rounded-cancha px-1 text-t2 titulo-ancho text-white hover:text-linea"
    >
      Fénix
    </Link>
  )
}

/** Banda de asfalto de cabecera con líneas de cancha (SCRUM-49). */
export function CourtHeader({
  title,
  titleId,
  titleRef,
  back,
  aside,
  subtitle,
  children,
  width = 'wide',
  overlap = false,
  lines = true,
}: CourtHeaderProps) {
  return (
    <header className="sobre-asfalto relative overflow-hidden bg-asfalto text-white">
      {lines ? <CourtLines box={overlap} /> : null}
      <div className={`relative mx-auto ${PAGE_WIDTH[width]} px-4 pt-3 sm:px-6 ${overlap ? 'pb-20' : 'pb-8'}`}>
        <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-3 gap-y-2">
          {back ? <BackLink to={back.to} label={back.label} /> : <BrandLink />}
          {aside}
        </div>
        {title !== undefined ? (
          <h1
            id={titleId}
            ref={titleRef}
            tabIndex={titleRef ? -1 : undefined}
            className="mt-5 pr-10 text-t1 titulo break-words sm:pr-0"
          >
            {title}
          </h1>
        ) : null}
        {subtitle ? <p className="mt-2 pr-10 text-base text-borde sm:pr-0">{subtitle}</p> : null}
        {children}
      </div>
    </header>
  )
}

/** Pantalla estándar: fondo losa, banda de cabecera y contenido centrado. */
export function Page({
  header,
  width = 'wide',
  overlap = false,
  children,
}: {
  header: ReactNode
  width?: PageWidth
  /** Debe coincidir con el `overlap` de la banda: sube el contenido sobre el asfalto. */
  overlap?: boolean
  children?: ReactNode
}) {
  return (
    <main className="min-h-screen bg-losa pb-16">
      {header}
      <div className={`relative mx-auto ${PAGE_WIDTH[width]} px-4 sm:px-6 ${overlap ? '-mt-14' : 'mt-6'}`}>{children}</div>
    </main>
  )
}
