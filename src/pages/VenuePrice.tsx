import '@fontsource/instrument-sans/latin-400.css'
import '@fontsource/instrument-sans/latin-600.css'
import '@fontsource/instrument-sans/latin-700.css'
import { useEffect, useId, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import { FormField } from '../components/FormField'
import { LoadingSkeleton } from '../components/LoadingSkeleton'
import { FOOTBALL_FORMATS, FORMAT_NAMES } from '../constants/formats'
import type { FootballFormat } from '../constants/formats'
import { ROUTES, venueDetailPath } from '../constants/routes'
import { useAuth } from '../context/auth-context'
import { useToast } from '../context/toast-context'
import { PrecioResumen } from '../features/canchas/PrecioResumen'
import {
  PRICE_NOTE_ERROR,
  PRICE_NOTE_MAX,
  parsePriceInput,
  pricePayload,
  samePrice,
  toVenuePrice,
} from '../features/canchas/precio'
import { forgetSelectorList } from '../features/canchas/selectorMemory'
import { comunaLabel } from '../features/canchas/venueText'
import { useLogoutOn401 } from '../hooks/useLogoutOn401'
import { ApiError } from '../services/api'
import { isOffensiveContent } from '../services/posts'
import { getVenue, updateVenue } from '../services/venues'
import type { VenueDetail } from '../services/venues'
import { errorMessage } from '../utils/errors'
import { decodeJwtSubject } from '../utils/jwt'
import '../styles/pizarraTokens.css'
import '../features/canchas/canchas.css'
import '../features/desafios/lanzar.css'
import '../features/canchas/precio.css'

export const PRICE_LOAD_ERROR = 'No pudimos cargar la cancha. Intenta de nuevo en unos minutos.'
export const PRICE_SAVE_ERROR = 'No pudimos guardar el precio. Intenta de nuevo en unos minutos.'
export const PRICE_NOTE_OFFENSIVE = 'Ese detalle no se puede publicar. Escríbelo de otra forma.'
export const PRICE_SAVED_TEXT = 'Precio guardado'
export const PRICE_REMOVED_TEXT = 'Precio quitado'
export const PRICE_UNCHANGED_TEXT = 'No hubo cambios para guardar'
export const PRICE_REMOVE_NOTICE = 'Al guardar se quita el precio: los capitanes dejarán de verlo.'
export const PRICE_FORMAT_HINT = 'Con el formato calculamos cuánto pone cada jugador. Toca el elegido para quitarlo.'

const TITLE_ID = 'venue-price-title'
const PRICE_ID = 'price-per-hour'
const FORMAT_ID = 'price-format'
const NOTE_ID = 'price-note'

type LoadState =
  | { status: 'loading' }
  | { status: 'notfound' }
  | { status: 'error'; message: string }
  | { status: 'ready'; venue: VenueDetail }

type FieldName = 'price' | 'format' | 'note'
type FieldErrors = Partial<Record<FieldName, string>>

/** Orden visual: decide qué campo recibe el foco cuando hay varios errores. */
const FIELD_ORDER: readonly FieldName[] = ['price', 'format', 'note']
const FIELD_DOM_ID: Record<FieldName, string> = { price: PRICE_ID, format: FORMAT_ID, note: NOTE_ID }

/** Nombres con los que el backend puede señalar cada campo en `errors[].field`. */
const FIELD_ALIASES: Record<string, FieldName> = {
  price: 'price',
  perHour: 'price',
  'price.perHour': 'price',
  format: 'format',
  'price.format': 'format',
  note: 'note',
  'price.note': 'note',
}

function saveFieldErrors(error: unknown): FieldErrors {
  if (!(error instanceof ApiError)) return {}
  const mapped: FieldErrors = {}
  for (const fieldError of error.errors) {
    const field = FIELD_ALIASES[fieldError.field]
    if (field && mapped[field] === undefined) mapped[field] = fieldError.message
  }
  // 422 OFFENSIVE_CONTENT: el filtro de groserías del muro, aplicado al detalle.
  if (isOffensiveContent(error) && mapped.note === undefined) {
    mapped.note = errorMessage(error, PRICE_NOTE_OFFENSIVE)
  }
  return mapped
}

/**
 * SCRUM-223 · "¿Cuánto cuesta jugar aquí?" (SPEC de gestión deportiva, artboard `Cancha-Precio`):
 * el dueño de la cancha carga el precio por hora, el formato y un detalle, y ve cómo lo verá un
 * capitán. Guarda con `PATCH /api/venues/:venueId` (`price`); vacío = quitar el precio.
 */
export function VenuePrice() {
  const { venueId } = useParams<{ venueId: string }>()
  const { accessToken } = useAuth()
  // RequireAuth ya garantiza el token; sin él (sesión cerrándose) no se pinta nada.
  if (accessToken === null || venueId === undefined) {
    return null
  }
  return <VenuePriceScreen key={venueId} accessToken={accessToken} venueId={venueId} />
}

function VenuePriceScreen({ accessToken, venueId }: { accessToken: string; venueId: string }) {
  const { user } = useAuth()
  const logoutOn401 = useLogoutOn401()
  const [state, setState] = useState<LoadState>({ status: 'loading' })
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    getVenue(venueId, accessToken, controller.signal)
      .then((venue) => {
        if (!controller.signal.aborted) {
          setState({ status: 'ready', venue })
        }
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted || logoutOn401(error)) {
          return
        }
        if (error instanceof ApiError && error.status === 404) {
          setState({ status: 'notfound' })
          return
        }
        setState({ status: 'error', message: errorMessage(error, PRICE_LOAD_ERROR) })
      })
    return () => controller.abort()
  }, [venueId, accessToken, logoutOn401, reloadKey])

  const backTo = venueDetailPath(venueId)
  const venue = state.status === 'ready' ? state.venue : null

  if (venue !== null) {
    // Identidad: user del login o, tras boot por refresh (user null), el sub del JWT.
    const myUserId = user?.id ?? decodeJwtSubject(accessToken)
    // Solo el dueño carga el precio; una cancha archivada no se edita. El resto vuelve al detalle.
    if (myUserId === null || myUserId !== venue.owner.id || venue.archived) {
      return <Navigate to={backTo} replace />
    }
  }

  return (
    <main className="pz-app pzc" aria-labelledby={TITLE_ID}>
      <div className="pzq-col">
        <header className="pzq-head">
          <Link to={backTo} aria-label="Volver a la cancha" className="pzq-back">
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
          <div className="pzq-head__text">
            <p className="pzc-eyebrow">Editar cancha</p>
            {venue ? (
              <p className="pzq-sub">
                {venue.name} · {comunaLabel(venue)}
              </p>
            ) : null}
          </div>
        </header>
        <h1 id={TITLE_ID} className="pzl-title pzq-title">
          ¿Cuánto <span className="pzq-accent">cuesta jugar aquí?</span>
        </h1>
        <p className="pzq-lead">Con el precio, los capitanes ven cuánto pone cada jugador antes de desafiar.</p>

        {state.status === 'loading' ? <LoadingSkeleton label="Cargando cancha" layout="detail" /> : null}

        {state.status === 'notfound' ? (
          <div role="alert" className="pzl-alert pzq-state">
            <p className="pzl-alert__text">No encontramos esta cancha.</p>
            <Link to={ROUTES.venues} className="pzl-alert__action pzq-alert-link">
              Volver a canchas
            </Link>
          </div>
        ) : null}

        {state.status === 'error' ? (
          <div role="alert" className="pzl-alert pzq-state">
            <p className="pzl-alert__text">{state.message}</p>
            <button
              type="button"
              className="pzl-alert__action"
              onClick={() => {
                setState({ status: 'loading' })
                setReloadKey((key) => key + 1)
              }}
            >
              Reintentar
            </button>
          </div>
        ) : null}

        {venue ? <PriceForm accessToken={accessToken} venue={venue} backTo={backTo} /> : null}
      </div>
    </main>
  )
}

function PriceForm({ accessToken, venue, backTo }: { accessToken: string; venue: VenueDetail; backTo: string }) {
  const logoutOn401 = useLogoutOn401()
  const { showToast } = useToast()
  const navigate = useNavigate()
  // Precio guardado: ausente (backend anterior), `null` o ilegible = sin precio.
  const [current] = useState(() => toVenuePrice(venue.price))
  const [priceText, setPriceText] = useState(current === null ? '' : String(current.perHour))
  const [format, setFormat] = useState<FootballFormat | null>(current?.format ?? null)
  const [note, setNote] = useState(current?.note ?? '')
  // El formato es de fútbol (F5 / F7 / F11): no se ofrece en una cancha que no tiene fútbol, salvo
  // que ya tenga uno guardado (para poder quitarlo).
  const showFormat = venue.sports.includes('futbol') || current?.format != null
  const [saving, setSaving] = useState(false)
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({})
  const [generalError, setGeneralError] = useState<{ message: string; retryable: boolean } | null>(null)
  // Cada pedido de foco es un objeto nuevo: el efecto corre después del render, con los campos
  // ya habilitados (un input disabled no recibe foco).
  const [focusRequest, setFocusRequest] = useState<{ field: FieldName } | null>(null)
  const formRef = useRef<HTMLFormElement>(null)
  const alertRef = useRef<HTMLDivElement>(null)
  const formatLegendId = useId()
  const formatHintId = useId()
  const formatErrorId = useId()
  const previewId = useId()

  useEffect(() => {
    if (focusRequest) {
      formRef.current?.querySelector<HTMLElement>(`#${FIELD_DOM_ID[focusRequest.field]}`)?.focus()
    }
  }, [focusRequest])

  // El botón vive en la barra fija: el aviso general se lleva a la vista.
  useEffect(() => {
    if (generalError && typeof alertRef.current?.scrollIntoView === 'function') {
      alertRef.current.scrollIntoView({ block: 'nearest' })
    }
  }, [generalError])

  function showErrors(errors: FieldErrors): void {
    setFieldErrors(errors)
    const first = FIELD_ORDER.find((field) => errors[field])
    if (first) {
      setFocusRequest({ field: first })
    }
  }

  function clearError(field: FieldName): void {
    if (fieldErrors[field]) {
      setFieldErrors((errors) => ({ ...errors, [field]: undefined }))
    }
  }

  const parsed = parsePriceInput(priceText)

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    if (saving) {
      return
    }
    setGeneralError(null)

    const clientErrors: FieldErrors = {}
    if (parsed.kind === 'invalid') {
      clientErrors.price = parsed.message
    }
    if (note.trim().length > PRICE_NOTE_MAX) {
      clientErrors.note = PRICE_NOTE_ERROR
    }
    if (clientErrors.price || clientErrors.note) {
      showErrors(clientErrors)
      return
    }
    setFieldErrors({})

    // Vacío = quitar el precio (`price: null`); el formato y el detalle no existen sin precio.
    const price = pricePayload(parsed.kind === 'valid' ? parsed.perHour : null, format, note)
    if (samePrice(current, price)) {
      showToast(PRICE_UNCHANGED_TEXT)
      navigate(backTo)
      return
    }

    setSaving(true)
    try {
      await updateVenue(venue.id, { price }, accessToken)
      forgetSelectorList() // El selector vuelve a pedir el listado con el precio nuevo.
      showToast(price === null ? PRICE_REMOVED_TEXT : PRICE_SAVED_TEXT)
      navigate(backTo)
    } catch (error) {
      // 401: limpia la sesión y RequireAuth redirige al login.
      if (logoutOn401(error)) {
        return
      }
      const mapped = saveFieldErrors(error)
      if (!showFormat) {
        // Sin el grupo en pantalla, un error de `format` no tendría dónde mostrarse.
        delete mapped.format
      }
      if (Object.keys(mapped).length > 0) {
        showErrors(mapped)
      } else if (error instanceof ApiError && error.status === 400) {
        // 400 sin un campo de esta pantalla (p. ej. un backend que aún no conoce `price`): el
        // mensaje genérico del servidor ("datos inválidos") confundiría; va el nuestro.
        setGeneralError({ message: PRICE_SAVE_ERROR, retryable: false })
      } else {
        setGeneralError({
          message: errorMessage(error, PRICE_SAVE_ERROR),
          retryable: !(error instanceof ApiError) || error.isNetworkError || (error.status ?? 500) >= 500,
        })
      }
      setSaving(false)
    }
  }

  const trimmedNote = note.trim()

  return (
    <form ref={formRef} onSubmit={(event) => void handleSubmit(event)} noValidate className="pzl-panel">
      {generalError ? (
        <div ref={alertRef} role="alert" className="pzl-alert">
          <p className="pzl-alert__text">{generalError.message}</p>
          {generalError.retryable ? (
            <button type="submit" className="pzl-alert__action">
              Reintentar
            </button>
          ) : null}
        </div>
      ) : null}

      <FormField
        id={PRICE_ID}
        name="perHour"
        label="Precio por hora (CLP)"
        type="text"
        inputMode="numeric"
        autoComplete="off"
        value={priceText}
        onChange={(value) => {
          setPriceText(value)
          clearError('price')
        }}
        maxLength={12}
        error={fieldErrors.price}
        disabled={saving}
        variant="pizarra"
      />

      {showFormat ? (
        <fieldset
          id={FORMAT_ID}
          tabIndex={-1}
          aria-labelledby={formatLegendId}
          aria-describedby={fieldErrors.format ? `${formatHintId} ${formatErrorId}` : formatHintId}
          className="pzl-field"
        >
          <legend id={formatLegendId} className="pzc-label">
            ¿Para qué formato? (opcional)
          </legend>
          <div className="pzc-chips">
            {FOOTBALL_FORMATS.map((option) => (
              <button
                key={option}
                type="button"
                className="pzc-filter-chip"
                aria-pressed={format === option}
                disabled={saving}
                onClick={() => {
                  setFormat((selected) => (selected === option ? null : option))
                  clearError('format')
                }}
              >
                {FORMAT_NAMES[option]}
              </button>
            ))}
          </div>
          <p id={formatHintId} className="pzc-muted">
            {PRICE_FORMAT_HINT}
          </p>
          {fieldErrors.format ? (
            <p id={formatErrorId} role="alert" className="pzl-error">
              {fieldErrors.format}
            </p>
          ) : null}
        </fieldset>
      ) : null}

      <FormField
        id={NOTE_ID}
        name="note"
        label="Detalle (opcional)"
        type="text"
        value={note}
        onChange={(value) => {
          setNote(value)
          clearError('note')
        }}
        placeholder="Ej: incluye petos y balón"
        maxLength={PRICE_NOTE_MAX}
        hint={`${note.length}/${PRICE_NOTE_MAX} caracteres`}
        error={fieldErrors.note}
        disabled={saving}
        variant="pizarra"
      />

      {parsed.kind === 'valid' ? (
        <section className="pzq-preview" aria-labelledby={previewId}>
          <h2 id={previewId} className="pzq-preview__title">
            Así lo verá el capitán
          </h2>
          <PrecioResumen perHour={parsed.perHour} format={format} note={trimmedNote === '' ? null : trimmedNote} />
        </section>
      ) : null}

      {parsed.kind === 'empty' && current !== null ? <p className="pzq-warn">{PRICE_REMOVE_NOTICE}</p> : null}

      <p className="pzq-help">
        Si el precio cambia según el horario, deja el más común. Puedes dejarlo vacío y no se mostrará.
      </p>

      {/* Barra fija del artboard: el único botón azul de la vista. */}
      <div className="pzc-dock">
        <div className="pzc-dock__inner pzc-dock__inner--narrow">
          <button type="submit" disabled={saving} className="pzc-cta pzc-dock__primary">
            {saving ? 'Guardando…' : 'Guardar precio'}
          </button>
        </div>
      </div>
    </form>
  )
}
