import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { ComunaSelect } from '../components/ComunaPicker'
import { FormField } from '../components/FormField'
import { SportChips } from '../components/SportChips'
import { Stepper } from '../components/Stepper'
import { VenueImage } from '../components/VenueImage'
import { Banner } from '../components/ui/Banner'
import { Button } from '../components/ui/Button'
import { CourtHeader, Page } from '../components/ui/CourtHeader'
import { FieldError, Hint } from '../components/ui/Field'
import { CARD_CLASS, LABEL_CLASS, buttonClass } from '../components/ui/styles'
import { SPORT_LABELS, SPORT_TOKENS, VENUE_NAME_MAX_LENGTH, VENUE_PHOTOS_MAX } from '../constants/sports'
import type { SportToken } from '../constants/sports'
import { ApiError } from '../services/api'
import type { Comuna } from '../services/comunas'
import { useComunas } from '../hooks/useComunas'
import { toFieldErrors } from '../utils/validation'
import { errorMessage } from '../utils/errors'
import {
  VENUE_FIELDS,
  firstErrorStep,
  parseLatLng,
  validateLatLng,
  validatePhotoUrl,
  validateVenueAddress,
  validateVenueCity,
  validateVenueComuna,
  validateVenueName,
  validateVenueSports,
} from '../utils/venueValidation'

export const LEGACY_COMUNA_HINT = 'Agrega la comuna para que tu cancha aparezca en las sugerencias'

const SAVE_FALLBACK_ERROR = 'No pudimos guardar la cancha. Intenta de nuevo en unos minutos.'

export interface VenueFormValues {
  name: string
  sports: SportToken[]
  address: string
  city: string
  /** SCRUM-47: id de la comuna ('' = sin elegir). */
  comunaId: string
  /** lat/lng como texto editable (se validan/parsean en el paso 2). */
  lat: string
  lng: string
  photos: string[]
}

const VENUE_FORM_STEPS = ['Nombre y deportes', 'Ubicación', 'Fotos', 'Confirmar'] as const
const PHOTOS_STEP = 2

export interface VenueFormProps {
  mode: 'create' | 'edit'
  initialValues?: Partial<VenueFormValues>
  /** La página ejecuta la mutación; los ApiError (400 con errors[]) se mapean aquí. */
  onSubmit: (values: VenueFormValues) => Promise<void>
  /** Aviso informativo que además deshabilita el guardado (p. ej. cancha archivada). */
  blockedNotice?: string | null
  /** Comuna actual de la cancha (edición): nombre visible antes de que cargue el catálogo. */
  initialComuna?: Comuna | null
  /** Link de vuelta de la cabecera (listado al crear, detalle al editar). */
  back?: { to: string; label: string }
}

const EMPTY_VALUES: VenueFormValues = {
  name: '',
  sports: [],
  address: '',
  city: '',
  comunaId: '',
  lat: '',
  lng: '',
  photos: [],
}

function valuesOf(partial: Partial<VenueFormValues>): VenueFormValues {
  return { ...EMPTY_VALUES, ...partial }
}

/** Ids de inputs en orden de foco cuando hay errores (sports → primer toggle). */
const FOCUS_ORDER = ['name', 'sport-futbol', 'city', 'comunaId', 'address', 'lat', 'lng', 'photo-url'] as const

function focusErrorForStep(errors: Record<string, string>): string | null {
  for (const id of FOCUS_ORDER) {
    const hasError =
      errors[id] !== undefined ||
      (id === 'sport-futbol' && errors.sports !== undefined) ||
      (id === 'lat' && errors.latLng !== undefined) ||
      (id === 'photo-url' && errors.photos !== undefined)
    if (hasError) {
      return id
    }
  }
  return null
}

export function VenueForm({ mode, initialValues, onSubmit, blockedNotice, initialComuna, back }: VenueFormProps) {
  const [values, setValues] = useState<VenueFormValues>(() => valuesOf(initialValues ?? {}))
  // Catálogo (caché de módulo compartida con el selector) para el nombre de la comuna en el resumen.
  const { state: comunasState } = useComunas()
  const [step, setStep] = useState(0)
  const [submitting, setSubmitting] = useState(false)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [generalError, setGeneralError] = useState<string | null>(null)
  const [advancedOpen, setAdvancedOpen] = useState(false)
  const [touched, setTouched] = useState<Record<string, boolean>>({})
  const [photoUrl, setPhotoUrl] = useState('')
  const [photoError, setPhotoError] = useState<string | null>(null)
  // Pedido de foco: se crea un objeto nuevo SOLO cuando llega un set nuevo de errores
  // (submit del cliente o respuesta del BE). Así tipear en un campo no mueve el foco.
  const [focusRequest, setFocusRequest] = useState<{ target: string } | null>(null)

  const isCreate = mode === 'create'
  // Comuna: obligatoria al crear y al editar una cancha que ya tiene (se puede cambiar, no
  // vaciar). Una cancha anterior a SCRUM-47 (sin comuna) se puede seguir editando sin elegirla.
  const comunaOptional = !isCreate && (initialValues?.comunaId ?? '') === ''
  const hasBlock = blockedNotice !== null && blockedNotice !== undefined && blockedNotice !== ''

  function markTouched(key: string): void {
    // Editar un campo descarta su error previo del BE.
    setFieldErrors((current) => {
      if (current[key] === undefined) {
        return current
      }
      const { [key]: _removed, ...rest } = current
      void _removed
      return rest
    })
    setTouched((current) => ({
      ...current,
      [key]: true,
      ...(key === 'lat' || key === 'lng' ? { lat: true, lng: true } : {}),
    }))
  }

  function setValue<K extends keyof VenueFormValues>(key: K, value: VenueFormValues[K]): void {
    markTouched(key)
    setValues((current) => ({ ...current, [key]: value }))
  }

  function toggleSport(sport: SportToken): void {
    markTouched('sports')
    setValues((current) => {
      const selected = current.sports.includes(sport)
      if (selected) {
        return { ...current, sports: current.sports.filter((item) => item !== sport) }
      }
      if (current.sports.length >= 3) {
        return current
      }
      return { ...current, sports: [...current.sports, sport] }
    })
  }

  function stepFieldErrors(): Record<string, string> {
    if (step === 0) {
      const errors: Record<string, string> = {}
      const nameError = validateVenueName(values.name)
      if (nameError) {
        errors.name = nameError
      }
      const sportsError = validateVenueSports(values.sports)
      if (sportsError) {
        errors.sports = sportsError
      }
      return errors
    }
    if (step === 1) {
      const errors: Record<string, string> = {}
      const cityError = validateVenueCity(values.city)
      if (cityError) {
        errors.city = cityError
      }
      const comunaError = comunaOptional ? null : validateVenueComuna(values.comunaId)
      if (comunaError) {
        errors.comunaId = comunaError
      }
      const addressError = validateVenueAddress(values.address)
      if (addressError) {
        errors.address = addressError
      }
      const latLngErrors = validateLatLng(values.lat, values.lng)
      if (latLngErrors.lat) {
        errors.lat = latLngErrors.lat
      }
      if (latLngErrors.lng) {
        errors.lng = latLngErrors.lng
      }
      return errors
    }
    return {}
  }

  function requestFocus(errors: Record<string, string>): void {
    const target = focusErrorForStep(errors)
    if (target) {
      setFocusRequest({ target })
    }
  }

  function goNext(): void {
    const errors = stepFieldErrors()
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors)
      setGeneralError(null)
      requestFocus(errors)
      return
    }
    // Una URL escrita sin pulsar "Agregar" se agrega sola; si es inválida, no se avanza.
    if (step === PHOTOS_STEP && !commitPendingPhoto()) {
      setGeneralError(null)
      setFocusRequest({ target: 'photo-url' })
      return
    }
    setFieldErrors({})
    setGeneralError(null)
    setStep((current) => Math.min(current + 1, VENUE_FORM_STEPS.length - 1))
  }

  function goBack(): void {
    setFieldErrors({})
    setGeneralError(null)
    setStep((current) => Math.max(current - 1, 0))
  }

  /** Agrega la URL escrita. Devuelve false si quedó un error de validación (inválida/duplicada). */
  function addPhoto(): boolean {
    const url = photoUrl.trim()
    const error = validatePhotoUrl(photoUrl)
    if (error) {
      setPhotoError(error)
      return false
    }
    if (values.photos.includes(url)) {
      setPhotoError('Esa foto ya está agregada')
      return false
    }
    setPhotoError(null)
    if (values.photos.length < VENUE_PHOTOS_MAX) {
      setValues((current) => ({ ...current, photos: [...current.photos, url] }))
      setPhotoUrl('')
    }
    return true
  }

  /** true si se puede avanzar: no hay URL pendiente, no hay cupo (el input no se muestra) o se agregó. */
  function commitPendingPhoto(): boolean {
    if (photoUrl.trim() === '' || values.photos.length >= VENUE_PHOTOS_MAX) {
      return true
    }
    return addPhoto()
  }

  function removePhoto(index: number): void {
    setValues((current) => ({ ...current, photos: current.photos.filter((_, i) => i !== index) }))
  }

  async function handleConfirm(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    // Enter en un input dispara el submit implícito del form: solo el paso final
    // envía. En el paso de fotos, Enter equivale a "Agregar"; en el resto, no hace nada.
    if (step !== VENUE_FORM_STEPS.length - 1) {
      if (step === PHOTOS_STEP && photoUrl.trim() !== '') {
        addPhoto()
      }
      return
    }
    if (submitting || hasBlock) {
      return
    }
    setGeneralError(null)
    setFieldErrors({})
    setSubmitting(true)
    try {
      await onSubmit(values)
    } catch (error) {
      if (error instanceof ApiError) {
        const apiErrors = toFieldErrors(error.errors, VENUE_FIELDS)
        if (Object.keys(apiErrors).length > 0) {
          setFieldErrors(apiErrors)
          requestFocus(apiErrors)
          setStep(firstErrorStep(error.errors))
        } else {
          setGeneralError(errorMessage(error, SAVE_FALLBACK_ERROR))
        }
      } else {
        setGeneralError(errorMessage(error, SAVE_FALLBACK_ERROR))
      }
    } finally {
      setSubmitting(false)
    }
  }

  // Foco en el primer campo con error tras una validación fallida o un salto de paso por
  // errores del BE. Depende solo del pedido de foco, nunca de fieldErrors: así, al tipear
  // en un campo (que descarta su error) el foco no salta a otro campo con error.
  useEffect(() => {
    if (focusRequest) {
      document.getElementById(focusRequest.target)?.focus()
    }
  }, [focusRequest])

  const isFinalStep = step === VENUE_FORM_STEPS.length - 1
  const liveErrors = stepFieldErrors()
  const nextDisabled = submitting || Object.keys(liveErrors).length > 0
  // Errores en vivo solo de campos ya tocados + errores del BE (el BE pisa al cliente).
  const errs: Record<string, string> = { ...fieldErrors }
  for (const key of Object.keys(liveErrors)) {
    if (touched[key] && errs[key] === undefined) {
      errs[key] = liveErrors[key]
    }
  }
  const summaryLatLng = parseLatLng(values.lat, values.lng)
  const knownComunas = initialComuna ? [initialComuna] : []
  const catalog = comunasState.status === 'ready' ? comunasState.comunas : []
  const summaryComuna =
    [...catalog, ...knownComunas].find((comuna) => comuna.id === values.comunaId)?.nombre ?? values.comunaId

  return (
    <Page
      width="form"
      overlap
      header={
        <CourtHeader width="form" overlap back={back} title={isCreate ? 'Registrar cancha' : 'Editar cancha'} />
      }
    >
      <div className={`p-5 sm:p-6 ${CARD_CLASS}`}>
        <p className="mb-4 text-base font-bold text-asfalto">
          Paso {step + 1} de {VENUE_FORM_STEPS.length}: {VENUE_FORM_STEPS[step]}
        </p>
        <Stepper steps={VENUE_FORM_STEPS} current={step} />

        {blockedNotice ? (
          <Banner tone="warning" role="alert" className="mt-4">
            {blockedNotice}
          </Banner>
        ) : null}
        {generalError ? <Banner className="mt-4">{generalError}</Banner> : null}

        <form onSubmit={handleConfirm} noValidate className="mt-5 space-y-4">
          {step === 0 ? (
            <div className="space-y-4">
              <FormField
                id="name"
                name="name"
                label="Nombre de la cancha"
                value={values.name}
                onChange={(value) => setValue('name', value)}
                maxLength={VENUE_NAME_MAX_LENGTH}
                hint={`${values.name.length}/${VENUE_NAME_MAX_LENGTH} caracteres`}
                error={errs.name}
                disabled={submitting}
              />
              <fieldset>
                <legend className={LABEL_CLASS}>Deportes</legend>
                <Hint>Elige entre 1 y 3 deportes</Hint>
                <div className="mt-2 flex flex-wrap gap-2">
                  {SPORT_TOKENS.map((sport) => {
                    const selected = values.sports.includes(sport)
                    const disabledByLimit = values.sports.length >= 3 && !selected
                    return (
                      <button
                        key={sport}
                        id={`sport-${sport}`}
                        type="button"
                        aria-pressed={selected}
                        disabled={disabledByLimit || submitting}
                        onClick={() => toggleSport(sport)}
                        className={`min-h-11 rounded-full border-2 px-4 text-base font-bold ${
                          selected
                            ? 'border-asfalto bg-asfalto text-white'
                            : 'border-tiza bg-superficie text-asfalto hover:border-asfalto'
                        } ${disabledByLimit ? 'cursor-not-allowed opacity-60' : ''}`}
                      >
                        {SPORT_LABELS[sport]}
                      </button>
                    )
                  })}
                </div>
                {errs.sports ? <FieldError className="mt-1.5">{errs.sports}</FieldError> : null}
              </fieldset>
            </div>
          ) : null}

          {step === 1 ? (
            <div className="space-y-4">
              <FormField
                id="city"
                name="city"
                label="Ciudad"
                value={values.city}
                onChange={(value) => setValue('city', value)}
                maxLength={100}
                error={errs.city}
                disabled={submitting}
              />
              <ComunaSelect
                id="comunaId"
                label="Comuna"
                value={values.comunaId}
                onChange={(id) => setValue('comunaId', id)}
                knownComunas={knownComunas}
                error={errs.comunaId}
                disabled={submitting}
              />
              {comunaOptional && values.comunaId === '' ? (
                <Banner tone="warning" role={null}>
                  {LEGACY_COMUNA_HINT}
                </Banner>
              ) : null}
              <FormField
                id="address"
                name="address"
                label="Dirección"
                value={values.address}
                onChange={(value) => setValue('address', value)}
                maxLength={200}
                multiline
                hint="Calle, número y referencias"
                error={errs.address}
                disabled={submitting}
              />
              <div className="rounded-cancha border-2 border-borde">
                <button
                  type="button"
                  aria-expanded={advancedOpen}
                  onClick={() => setAdvancedOpen((open) => !open)}
                  className="flex min-h-11 w-full items-center justify-between rounded-cancha px-3 text-base font-semibold text-asfalto hover:bg-losa"
                >
                  Avanzado (opcional)
                  <span aria-hidden="true" className="text-t3 font-bold text-tiza">
                    {advancedOpen ? '−' : '+'}
                  </span>
                </button>
                {advancedOpen ? (
                  <div className="space-y-4 border-t-2 border-borde p-3">
                    <FormField
                      id="lat"
                      name="lat"
                      label="Latitud"
                      type="number"
                      value={values.lat}
                      onChange={(value) => setValue('lat', value)}
                      error={errs.lat}
                      disabled={submitting}
                    />
                    <FormField
                      id="lng"
                      name="lng"
                      label="Longitud"
                      type="number"
                      value={values.lng}
                      onChange={(value) => setValue('lng', value)}
                      error={errs.lng}
                      disabled={submitting}
                    />
                    {errs.latLng ? <FieldError>{errs.latLng}</FieldError> : null}
                  </div>
                ) : null}
              </div>
              <Hint>El autocompletado de ubicación llega pronto.</Hint>
            </div>
          ) : null}

          {step === PHOTOS_STEP ? (
            <div className="space-y-4">
              <Hint>La subida directa de fotos llega pronto.</Hint>
              {values.photos.length > 0 ? (
                <ul aria-label="Fotos agregadas" className="grid grid-cols-2 gap-3">
                  {values.photos.map((photo, index) => (
                    <li key={photo} className="space-y-1">
                      <VenueImage
                        src={photo}
                        alt={`Foto ${index + 1} de la cancha`}
                        className="h-24 w-full rounded-cancha"
                      />
                      <button
                        type="button"
                        aria-label={`Quitar foto ${index + 1}`}
                        disabled={submitting}
                        onClick={() => removePhoto(index)}
                        className="inline-flex min-h-11 items-center px-1 text-base font-bold text-cono-texto underline decoration-2 underline-offset-4 disabled:opacity-60"
                      >
                        Quitar
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
              <p className="text-sm font-semibold text-tiza">
                {values.photos.length} de {VENUE_PHOTOS_MAX} fotos
              </p>
              {values.photos.length < VENUE_PHOTOS_MAX ? (
                <div className="space-y-1">
                  <div className="flex gap-2">
                    <div className="flex-1">
                      <FormField
                        id="photo-url"
                        name="photoUrl"
                        label="URL de la foto"
                        value={photoUrl}
                        onChange={(value) => {
                          setPhotoUrl(value)
                          setPhotoError(null)
                        }}
                        error={photoError ?? undefined}
                        disabled={submitting}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={addPhoto}
                      disabled={submitting}
                      className={`mt-[1.6875rem] shrink-0 ${buttonClass('secondary')}`}
                    >
                      Agregar
                    </button>
                  </div>
                </div>
              ) : (
                <Hint>Llegaste al máximo de {VENUE_PHOTOS_MAX} fotos.</Hint>
              )}
              {errs.photos ? <FieldError>{errs.photos}</FieldError> : null}
            </div>
          ) : null}

          {isFinalStep ? (
            <div className="rounded-cancha border-2 border-borde p-4">
              <h2 className="mb-2 text-t3 titulo">Resumen</h2>
              <dl className="divide-y-2 divide-losa text-base">
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2.5">
                  <dt className="text-tiza">Nombre</dt>
                  <dd className="min-w-0 text-right font-bold break-words">{values.name.trim()}</dd>
                </div>
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2.5">
                  <dt className="text-tiza">Deportes</dt>
                  <dd>
                    <SportChips sports={values.sports} />
                  </dd>
                </div>
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2.5">
                  <dt className="text-tiza">Ciudad</dt>
                  <dd className="min-w-0 text-right font-bold break-words">{values.city.trim()}</dd>
                </div>
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2.5">
                  <dt className="text-tiza">Comuna</dt>
                  <dd className="min-w-0 text-right font-bold break-words">{summaryComuna || '—'}</dd>
                </div>
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2.5">
                  <dt className="text-tiza">Dirección</dt>
                  <dd className="min-w-0 text-right font-bold break-words">{values.address.trim()}</dd>
                </div>
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2.5">
                  <dt className="text-tiza">Coordenadas</dt>
                  <dd className="min-w-0 text-right font-bold break-words">
                    {summaryLatLng.lat !== undefined && summaryLatLng.lng !== undefined
                      ? `${summaryLatLng.lat}, ${summaryLatLng.lng}`
                      : '—'}
                  </dd>
                </div>
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2.5">
                  <dt className="text-tiza">Fotos</dt>
                  <dd className="min-w-0 text-right font-bold break-words">
                    {values.photos.length > 0 ? `${values.photos.length} foto(s)` : '—'}
                  </dd>
                </div>
              </dl>
            </div>
          ) : null}

          <div className="sticky bottom-0 z-20 -mx-5 flex items-center gap-3 border-t-2 border-losa bg-superficie px-5 py-3 sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:px-0 sm:py-0">
            {step > 0 ? (
              <Button variant="quiet" onClick={goBack} disabled={submitting}>
                Atrás
              </Button>
            ) : null}
            {/* keys distintas: React no debe reusar el nodo y cambiarle type button→submit
                dentro del mismo clic (en navegadores eso dispara el submit al pasar al paso 4). */}
            {!isFinalStep ? (
              <button
                key="next"
                type="button"
                onClick={goNext}
                disabled={nextDisabled}
                className={`flex-1 ${buttonClass('primary')}`}
              >
                Siguiente
              </button>
            ) : (
              <button
                key="confirm"
                type="submit"
                disabled={submitting || hasBlock}
                className={`flex-1 ${buttonClass('primary')}`}
              >
                {submitting
                  ? isCreate
                    ? 'Registrando…'
                    : 'Guardando…'
                  : isCreate
                    ? 'Confirmar registro'
                    : 'Guardar cambios'}
              </button>
            )}
          </div>
        </form>
      </div>
    </Page>
  )
}
