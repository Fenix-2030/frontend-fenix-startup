import '@fontsource/instrument-sans/latin-400.css'
import '@fontsource/instrument-sans/latin-600.css'
import '@fontsource/instrument-sans/latin-700.css'
import { Fragment, useEffect, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { Link } from 'react-router-dom'
import { LoadingSkeleton } from '../components/LoadingSkeleton'
import { ROUTES } from '../constants/routes'
import { useAuth } from '../context/auth-context'
import {
  DAYS,
  SLOTS,
  SLOTS_LEGEND,
  arrowTarget,
  cellKey,
  cellLabel,
  sameSelection,
  savedText,
  summaryText,
  toCells,
  toSelection,
  toggleCell,
} from '../features/disponibilidad/disponibilidad'
import type { CellSelection } from '../features/disponibilidad/disponibilidad'
import { useLogoutOn401 } from '../hooks/useLogoutOn401'
import { ApiError } from '../services/api'
import { getMyAvailability, saveMyAvailability } from '../services/availability'
import type { AvailabilityDay, AvailabilitySlot } from '../services/availability'
import { errorMessage } from '../utils/errors'
import '../styles/pizarraTokens.css'
import '../features/canchas/canchas.css'
import '../features/desafios/lanzar.css'
import '../features/disponibilidad/disponibilidad.css'

export const AVAILABILITY_LOAD_ERROR = 'No pudimos cargar tu disponibilidad. Intenta de nuevo en unos minutos.'
export const AVAILABILITY_SAVE_ERROR =
  'No pudimos guardar tu disponibilidad. Tus casillas siguen marcadas: intenta de nuevo.'
export const AVAILABILITY_PRIVACY = 'Solo la ven tus equipos.'
export const AVAILABILITY_INVITE =
  'Todavía no marcas tu disponibilidad. Toca los días y franjas en que sueles poder jugar, y guárdala.'
export const AVAILABILITY_UNSAVED = 'Tienes cambios sin guardar.'

type ScreenState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  /** `saved` = lo último que confirmó el servidor; `everSaved: false` = `updatedAt: null`. */
  | { status: 'ready'; saved: CellSelection; everSaved: boolean }

const TITLE_ID = 'availability-title'
const LEGEND_ID = 'availability-legend'

/**
 * Un 404 es "el endpoint todavía no existe" (el backend se despliega aparte) o un mensaje de ruta
 * que no le sirve a nadie: se muestra el texto propio. El resto usa el mensaje del `ApiError`
 * (incluido el fijo de fallo de red).
 */
function friendlyError(error: unknown, fallback: string): string {
  if (error instanceof ApiError && error.status === 404) {
    return fallback
  }
  return errorMessage(error, fallback)
}

function isAbort(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError'
}

/**
 * SCRUM-225 · "¿Cuándo puedes jugar?" (`/disponibilidad`): grilla semanal de 7 días × mañana,
 * tarde y noche. Carga con GET y guarda con PUT (reemplazo total) `/api/users/me/availability`.
 */
export function Availability() {
  const { accessToken } = useAuth()
  // RequireAuth ya garantiza el token; sin él (sesión cerrándose) no se pinta nada.
  if (accessToken === null) {
    return null
  }
  return <AvailabilityScreen accessToken={accessToken} />
}

function AvailabilityScreen({ accessToken }: { accessToken: string }) {
  const logoutOn401 = useLogoutOn401()
  const [state, setState] = useState<ScreenState>({ status: 'loading' })
  const [reloadKey, setReloadKey] = useState(0)
  const [selection, setSelection] = useState<CellSelection>(() => new Set<string>())
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [notice, setNotice] = useState('')
  const titleRef = useRef<HTMLHeadingElement>(null)
  const gridRef = useRef<HTMLDivElement>(null)
  const saveRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const controller = new AbortController()
    getMyAvailability(accessToken, controller.signal)
      .then((availability) => {
        if (controller.signal.aborted) {
          return
        }
        const saved = toSelection(availability.slots)
        setSelection(saved)
        setState({ status: 'ready', saved, everSaved: availability.updatedAt !== null })
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted || isAbort(error) || logoutOn401(error)) {
          return
        }
        setState({ status: 'error', message: friendlyError(error, AVAILABILITY_LOAD_ERROR) })
      })
    return () => controller.abort()
  }, [accessToken, logoutOn401, reloadKey])

  function handleReload(): void {
    // El botón desaparece con la alerta: el foco pasa al título para no perderse.
    titleRef.current?.focus()
    setState({ status: 'loading' })
    setReloadKey((key) => key + 1)
  }

  function handleToggle(day: AvailabilityDay, slot: AvailabilitySlot): void {
    setSelection((current) => toggleCell(current, day, slot))
    setNotice('')
  }

  function handleArrow(event: KeyboardEvent<HTMLButtonElement>, row: number, col: number): void {
    const target = arrowTarget({ row, col }, event.key)
    if (target === null) {
      return
    }
    const cell = gridRef.current?.querySelector<HTMLElement>(`[data-row="${target.row}"][data-col="${target.col}"]`)
    if (cell) {
      event.preventDefault()
      cell.focus()
    }
  }

  function handleSave(): void {
    if (saving || state.status !== 'ready') {
      return
    }
    const submitted = selection
    setSaving(true)
    setSaveError(null)
    setNotice('')
    saveMyAvailability(accessToken, toCells(submitted))
      .then((availability) => {
        const saved = toSelection(availability.slots)
        setState({ status: 'ready', saved, everSaved: true })
        // Si alguien cambió una casilla mientras se guardaba, su cambio queda como pendiente.
        setSelection((current) => (sameSelection(current, submitted) ? saved : current))
        setNotice(savedText(saved.size))
      })
      .catch((error: unknown) => {
        if (!logoutOn401(error)) {
          setSaveError(friendlyError(error, AVAILABILITY_SAVE_ERROR))
        }
      })
      .finally(() => setSaving(false))
  }

  function handleRetrySave(): void {
    // "Reintentar" desaparece con la alerta: el foco pasa al botón de guardar.
    saveRef.current?.focus()
    handleSave()
  }

  const ready = state.status === 'ready' ? state : null
  const dirty = ready !== null && !sameSelection(ready.saved, selection)

  return (
    <main className="pz-app pzc" aria-labelledby={TITLE_ID}>
      <div className="pzdisp-col">
        <header className="pzdisp-head">
          <Link to={ROUTES.profile} className="pzdisp-back" aria-label="Volver a Mi perfil">
            <svg
              aria-hidden="true"
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M15 5l-7 7 7 7" />
            </svg>
          </Link>
          <div className="pzdisp-head__text">
            <p className="pzc-eyebrow">Mi disponibilidad</p>
            <p className="pzdisp-head__sub">Para todos tus equipos</p>
          </div>
        </header>

        <h1 id={TITLE_ID} ref={titleRef} tabIndex={-1} className="pzdisp-title">
          ¿Cuándo <span className="pzdisp-title__hl">puedes jugar?</span>
        </h1>
        <p className="pzdisp-lead">
          Marca cuándo sueles poder jugar. Tu disponibilidad se repite todas las semanas y tu capitán la usa para
          proponer el mejor horario.
        </p>

        {state.status === 'loading' ? <LoadingSkeleton label="Cargando tu disponibilidad" layout="calendar" /> : null}

        {state.status === 'error' ? (
          <div role="alert" className="pzl-alert">
            <p className="pzl-alert__text">{state.message}</p>
            <button type="button" className="pzl-alert__action" onClick={handleReload}>
              Reintentar
            </button>
          </div>
        ) : null}

        {ready ? (
          <>
            {ready.everSaved ? null : <p className="pzdisp-invite">{AVAILABILITY_INVITE}</p>}

            <div
              ref={gridRef}
              role="group"
              aria-labelledby={TITLE_ID}
              aria-describedby={LEGEND_ID}
              className="pzdisp-grid"
            >
              {/* Rótulos solo visuales: cada casilla ya dice su día y su franja ("Martes, noche"). */}
              <span aria-hidden="true" />
              {SLOTS.map((slot) => (
                <span key={slot.slot} aria-hidden="true" className="pzdisp-colhead">
                  {slot.label}
                </span>
              ))}
              {DAYS.map((day, row) => (
                <Fragment key={day.day}>
                  <span aria-hidden="true" className="pzdisp-day">
                    {day.short}
                  </span>
                  {SLOTS.map((slot, col) => {
                    const pressed = selection.has(cellKey(day.day, slot.slot))
                    return (
                      <button
                        key={slot.slot}
                        type="button"
                        className="pzdisp-cell"
                        aria-pressed={pressed}
                        aria-label={cellLabel(day, slot)}
                        data-row={row}
                        data-col={col}
                        onClick={() => handleToggle(day.day, slot.slot)}
                        onKeyDown={(event) => handleArrow(event, row, col)}
                      >
                        {pressed ? (
                          <svg
                            aria-hidden="true"
                            width="16"
                            height="16"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="3"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          >
                            <path d="M5 12l5 5 9-10" />
                          </svg>
                        ) : null}
                      </button>
                    )
                  })}
                </Fragment>
              ))}
            </div>

            <p id={LEGEND_ID} className="pzdisp-legend">
              {SLOTS_LEGEND}
            </p>
            <p className="pzdisp-summary">
              {summaryText(selection.size)}
              {dirty ? ` ${AVAILABILITY_UNSAVED}` : ''}
            </p>

            <div className="pzdisp-foot">
              <p className="pzdisp-privacy">{AVAILABILITY_PRIVACY}</p>
              {saveError ? (
                <div role="alert" className="pzl-alert">
                  <p className="pzl-alert__text">{saveError}</p>
                  <button type="button" className="pzl-alert__action" onClick={handleRetrySave}>
                    Reintentar
                  </button>
                </div>
              ) : null}
              <p role="status" className="pzdisp-status">
                {notice}
              </p>
              <button
                ref={saveRef}
                type="button"
                className="pzc-cta pzdisp-save"
                aria-disabled={saving ? true : undefined}
                onClick={handleSave}
              >
                {saving ? 'Guardando…' : 'Guardar disponibilidad'}
              </button>
            </div>
          </>
        ) : null}
      </div>
    </main>
  )
}
