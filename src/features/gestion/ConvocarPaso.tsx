import { CALLUP_MAX_PLAYERS } from '../../services/callup'
import { teamInitials } from '../desafios/bandeja'
import {
  CALLUP_HINT,
  CALLUP_LATER_LABEL,
  CALLUP_LIMIT_TEXT,
  NO_PRESELECTION_TEXT,
  countsLine,
  noticeLine,
  pickCounts,
  playerAria,
  roleText,
} from './convocar'
import type { Picks, RosterPlayer } from './convocar'
import './gestion.css'

export interface ConvocarPasoProps {
  roster: readonly RosterPlayer[]
  picks: Picks
  onToggle: (userId: string) => void
  /** Jugadores por lado del formato del equipo; `null` sin formato. */
  needed: number | null
  /** La app sabe quién puede a esa hora (hay preselección). */
  hasAvailability: boolean
  /** Reemplaza al aviso de "sin preselección" cuando el motivo es otro (p. ej. falta elegir la hora). */
  hint?: string
  /** "No marcaron que pueden el sábado: …" o `null`. */
  missing: string | null
  onLater: () => void
  disabled?: boolean
}

/**
 * SCRUM-237 · Convocatoria antes de enviar (lienzo "Gestion-4-Convocatoria"): el plantel en fichas
 * y un toque por ficha para pasarla de titular a banca y a fuera. Parte con los que marcaron que
 * pueden a esa hora; sin ese dato no preelige a nadie y se puede dejar para después (vista normal).
 */
export function ConvocarPaso({
  roster,
  picks,
  onToggle,
  needed,
  hasAvailability,
  hint,
  missing,
  onLater,
  disabled = false,
}: ConvocarPasoProps) {
  const counts = pickCounts(roster, picks)
  const notice = noticeLine(counts.convened)
  return (
    <div className="pzg-squad">
      <p className="pzg-squad__counts" aria-live="polite">
        {countsLine(counts, needed)}
      </p>
      <p className="pzg-squad__hint">
        {hasAvailability ? CALLUP_HINT : `${hint ?? NO_PRESELECTION_TEXT} ${CALLUP_HINT}`}
      </p>
      <ul className="pzg-squad__grid">
        {roster.map((player) => {
          const role = picks[player.userId]
          return (
            <li key={player.userId}>
              <button
                type="button"
                className="pzg-player"
                data-role={role ?? 'fuera'}
                aria-label={playerAria(player, role)}
                onClick={() => onToggle(player.userId)}
                disabled={disabled}
              >
                <span className="pzg-player__disc" data-captain={player.isCaptain ? 'true' : undefined} aria-hidden="true">
                  {teamInitials(player.name)}
                </span>
                <span className="pzg-player__name" aria-hidden="true">
                  {player.name}
                </span>
                <span className="pzg-player__role" aria-hidden="true">
                  {roleText(role)}
                </span>
              </button>
            </li>
          )
        })}
      </ul>
      {counts.convened >= CALLUP_MAX_PLAYERS ? <p className="pzg-squad__note">{CALLUP_LIMIT_TEXT}</p> : null}
      {missing !== null ? <p className="pzg-squad__note">{missing}</p> : null}
      {/* Línea reservada: aparece y desaparece con el primer convocado sin mover el botón de abajo. */}
      <p className="pzg-squad__notice">{notice}</p>
      <button type="button" className="pzl-link pzg-squad__later" onClick={onLater} disabled={disabled}>
        {CALLUP_LATER_LABEL}
      </button>
    </div>
  )
}
