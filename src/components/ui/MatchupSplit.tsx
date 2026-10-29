import type { Ref } from 'react'

export interface MatchupSide {
  name: string
  /** "Propone" / "Rival". */
  caption: string
  /** Lado del equipo del usuario: nombre destacado + marca "Tu equipo". */
  mine?: boolean
}

export interface MatchupSplitProps {
  left: MatchupSide
  right: MatchupSide
  /** card = sobre blanco (MatchCard, resumen); court = cancha pintada sobre asfalto (detalle). */
  variant?: 'card' | 'court'
  /** Elemento que contiene los nombres (su texto es "A vs B"). */
  as?: 'h1' | 'h2' | 'h3' | 'p'
  titleId?: string
  titleRef?: Ref<HTMLHeadingElement>
}

const COLS = 'grid grid-cols-[minmax(0,1fr)_3.5rem_minmax(0,1fr)] gap-x-2'

/**
 * SCRUM-50 (QA de SCRUM-49): a 320 px los nombres se partían a mitad de
 * palabra ("Halcon/es"). El tamaño es fluido (baja en pantallas angostas) y el
 * corte usa guiones según el idioma (`lang="es"`); `break-words` queda solo
 * como último recurso para palabras más largas que la columna.
 */
const CARD_NAME = 'text-[clamp(1rem,4.8vw,1.25rem)] leading-[1.05] titulo hyphens-auto break-words'
const COURT_NAME = 'text-[clamp(1rem,5vw,1.5rem)] leading-[1.05] titulo hyphens-auto break-words'

/**
 * SCRUM-50 (2ª vuelta): en la cancha, la separación entre las dos columnas de nombres
 * tiene que ser MAYOR que el diámetro del círculo central; si no, un nombre largo
 * entra en el anillo (a 320, 360 y 390 px lo hacía, por ambos lados). Círculo 5rem
 * (80 px) con separación 5.5rem en mobile; 7rem con 8rem desde `sm`. Si se cambia el
 * tamaño del círculo, se cambia también la separación.
 */
const COURT_COLS = 'grid grid-cols-2 gap-x-[5.5rem] sm:gap-x-32'
const COURT_CIRCLE = 'h-20 w-20 sm:h-28 sm:w-28'

/**
 * Los dos equipos separados por la línea de mitad de cancha y el círculo
 * central "vs" (motivo principal de SCRUM-49). La línea y el círculo son
 * decorativos (aria-hidden); el texto de los nombres se lee "A vs B".
 */
export function MatchupSplit({ left, right, variant = 'card', as: Tag = 'p', titleId, titleRef }: MatchupSplitProps) {
  if (variant === 'court') {
    return <CourtSplit left={left} right={right} as={Tag} titleId={titleId} titleRef={titleRef} />
  }
  return (
    <div className="relative">
      <span aria-hidden="true" className="absolute -top-3 -bottom-4 left-1/2 -ml-px w-0.5 bg-cancha" />
      <Tag
        id={titleId}
        ref={titleRef as Ref<HTMLHeadingElement>}
        tabIndex={titleRef ? -1 : undefined}
        className={`relative items-center py-1 ${COLS}`}
      >
        <span className={`${CARD_NAME} ${left.mine ? 'text-cancha' : 'text-asfalto'}`}>
          {left.name}
          {left.mine ? <span className="sr-only"> (tu equipo)</span> : null}
        </span>{' '}
        <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-full border-2 border-cancha bg-superficie text-base font-extrabold text-cancha">
          vs
        </span>{' '}
        <span className={`text-right ${CARD_NAME} ${right.mine ? 'text-cancha' : 'text-asfalto'}`}>
          {right.name}
          {right.mine ? <span className="sr-only"> (tu equipo)</span> : null}
        </span>
      </Tag>
      <div className={`relative mt-1 text-sm text-tiza ${COLS}`}>
        <Caption side={left} />
        <span />
        <Caption side={right} align="right" />
      </div>
    </div>
  )
}

function Caption({ side, align = 'left', dark = false }: { side: MatchupSide; align?: 'left' | 'right'; dark?: boolean }) {
  return (
    <span className={`flex flex-wrap items-center gap-x-1.5 gap-y-1 ${align === 'right' ? 'justify-end text-right' : ''}`}>
      <span>{side.caption}</span>
      {side.mine ? (
        <span
          aria-hidden="true"
          className={`rounded-full px-2 text-sm font-semibold ${dark ? 'bg-linea text-asfalto' : 'border border-cancha text-cancha'}`}
        >
          Tu equipo
        </span>
      ) : null}
    </span>
  )
}

function CourtSplit({
  left,
  right,
  as: Tag,
  titleId,
  titleRef,
}: {
  left: MatchupSide
  right: MatchupSide
  as: 'h1' | 'h2' | 'h3' | 'p'
  titleId?: string
  titleRef?: Ref<HTMLHeadingElement>
}) {
  const sideText = (side: MatchupSide) => `${side.caption}: ${side.name}${side.mine ? ' (tu equipo)' : ''}.`
  return (
    <div className="relative">
      <Tag
        id={titleId}
        ref={titleRef as Ref<HTMLHeadingElement>}
        tabIndex={titleRef ? -1 : undefined}
        className="relative flex min-h-56 flex-col justify-between gap-3 border-2 border-white/35 p-4 sm:min-h-64"
      >
        <span aria-hidden="true" className="absolute inset-y-0 left-1/2 -ml-[1.5px] w-[3px] bg-linea" />
        <span
          aria-hidden="true"
          className={`absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border-3 border-linea ${COURT_CIRCLE}`}
        />
        <span aria-hidden="true" className={`relative text-sm text-borde ${COURT_COLS}`}>
          <Caption side={left} dark />
          <Caption side={right} align="right" dark />
        </span>
        <span className={`items-end ${COURT_COLS}`}>
          <span className={`relative ${COURT_NAME} ${left.mine ? 'text-linea' : 'text-white'}`}>
            {left.name}
          </span>{' '}
          <span className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 text-t3 font-extrabold text-white">
            vs
          </span>{' '}
          <span className={`relative text-right ${COURT_NAME} ${right.mine ? 'text-linea' : 'text-white'}`}>
            {right.name}
          </span>
        </span>
      </Tag>
      <p className="sr-only">
        {sideText(left)} {sideText(right)}
      </p>
    </div>
  )
}
