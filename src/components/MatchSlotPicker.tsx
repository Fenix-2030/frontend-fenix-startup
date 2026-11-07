import { useState } from 'react'
import type { VenueOccupancyState } from '../hooks/useVenueOccupancy'
import {
  MATCH_DURATIONS,
  MATCH_DURATION_LABELS,
  SLOT_GROUPS,
  availabilityLabel,
  blocksForDay,
  buildDaySlots,
  occupiedLabel,
  slotAvailability,
} from '../utils/matchSlots'
import type { DaySlot, SlotAvailability } from '../utils/matchSlots'
import { Spinner } from './Spinner'
import { Banner } from './ui/Banner'
import { FieldError, Hint, Label } from './ui/Field'
import { INPUT_CLASS, LABEL_CLASS, buttonClass } from './ui/styles'

export const MATCH_DAY_ID = 'match-day'
export const MATCH_DURATION_ID = 'match-duration'
export const MATCH_START_ID = 'match-start'

export const OCCUPANCY_LOADING_TEXT = 'Cargando horarios…'
export const OCCUPANCY_EMPTY_TEXT = 'La cancha no tiene partidos confirmados este día'
export const OCCUPANCY_ERROR_TEXT =
  'No pudimos ver la ocupación de la cancha. Puedes elegir igual; si el horario está tomado te avisaremos al enviar.'
const NO_VENUE_TEXT = 'Elige una cancha para ver sus horarios.'
const NO_DAY_TEXT = 'Elige el día para ver los horarios.'

/**
 * Chip de opción (estilo RADIO_CARD_CLASS en píldora): seleccionado = cancha sólido;
 * foco = outline cancha; deshabilitado (aria-disabled) = losa tachado.
 */
const CHIP_CLASS =
  'relative flex min-h-11 cursor-pointer items-center justify-center rounded-cancha border-2 border-borde bg-superficie px-2 text-base font-semibold text-asfalto tabular-nums hover:border-tiza has-[:checked]:border-cancha has-[:checked]:bg-cancha has-[:checked]:text-white has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-cancha has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-60'
const CHIP_OFF_CLASS = 'cursor-not-allowed border-losa bg-losa text-tiza line-through hover:border-losa'

export interface MatchSlotPickerErrors {
  day?: string
  startAt?: string
  endAt?: string
}

export interface MatchSlotPickerProps {
  /** "YYYY-MM-DD" en Chile ('' = sin día). */
  dayKey: string
  minDay: string
  maxDay: string
  onDayChange: (dayKey: string) => void
  duration: number
  onDurationChange: (minutes: number) => void
  /** ISO UTC del inicio elegido (válido) o ''. */
  selectedStart: string
  onStartChange: (iso: string) => void
  /** true cuando ya hay cancha: sin cancha no se muestra la grilla. */
  hasVenue: boolean
  occupancy: VenueOccupancyState
  onRetryOccupancy: () => void
  errors: MatchSlotPickerErrors
  disabled?: boolean
  now: Date
}

/**
 * Paso "Cancha y horario" (SCRUM-63): día, duración (60/90/120) y grilla de inicios
 * cada 30 min agrupados, con los inicios que chocan con la ocupación deshabilitados.
 * Las dos opciones son radiogroups nativos: las flechas mueven la selección.
 */
export function MatchSlotPicker({
  dayKey,
  minDay,
  maxDay,
  onDayChange,
  duration,
  onDurationChange,
  selectedStart,
  onStartChange,
  hasVenue,
  occupancy,
  onRetryOccupancy,
  errors,
  disabled = false,
  now,
}: MatchSlotPickerProps) {
  const [showMadrugada, setShowMadrugada] = useState(false)
  const loading = occupancy.status === 'loading'
  const blocks = occupancy.status === 'ready' ? occupancy.blocks : []
  const dayBlocks = occupancy.status === 'ready' ? blocksForDay(blocks, dayKey) : []
  const slots = hasVenue && dayKey !== '' ? buildDaySlots(dayKey) : []
  const selectedSlot = slots.find((slot) => slot.start.toISOString() === selectedStart)
  // La madrugada se abre sola si el inicio elegido está ahí.
  const madrugadaOpen = showMadrugada || selectedSlot?.group === 'madrugada'

  function renderChip(slot: DaySlot) {
    const iso = slot.start.toISOString()
    const availability: SlotAvailability = slotAvailability(slot.start, duration, blocks, now)
    const reason = availabilityLabel(availability)
    const descId = `match-start-desc-${slot.minutes}`
    return (
      <li key={iso}>
        <label className={`${CHIP_CLASS}${availability.disabled ? ` ${CHIP_OFF_CLASS}` : ''}`}>
          <input
            type="radio"
            name={MATCH_START_ID}
            value={iso}
            checked={selectedStart === iso}
            disabled={disabled || loading}
            aria-disabled={availability.disabled ? true : undefined}
            aria-describedby={reason ? descId : undefined}
            onChange={() => {
              if (!availability.disabled) {
                onStartChange(iso)
              }
            }}
            className="sr-only"
          />
          {slot.label}
        </label>
        {reason ? (
          <span id={descId} className="sr-only">
            {reason}
          </span>
        ) : null}
      </li>
    )
  }

  function renderGroup(groupId: (typeof SLOT_GROUPS)[number]['id'], label: string) {
    const groupSlots = slots.filter((slot) => slot.group === groupId)
    if (groupSlots.length === 0) {
      return null
    }
    const headingId = `match-start-group-${groupId}`
    return (
      <div key={groupId} className="space-y-1.5">
        <p id={headingId} className="text-sm font-semibold text-tiza">
          {label}
        </p>
        <ul aria-labelledby={headingId} className="grid grid-cols-4 gap-2 sm:grid-cols-6">
          {groupSlots.map(renderChip)}
        </ul>
      </div>
    )
  }

  return (
    <fieldset className="min-w-0 space-y-4">
      <legend className="text-t3 titulo">Horario</legend>

      <div className="min-w-0 space-y-1.5">
        <Label htmlFor={MATCH_DAY_ID}>Día</Label>
        <input
          id={MATCH_DAY_ID}
          type="date"
          value={dayKey}
          min={minDay}
          max={maxDay}
          onChange={(event) => onDayChange(event.target.value)}
          disabled={disabled}
          aria-invalid={errors.day ? true : undefined}
          aria-describedby={errors.day ? 'match-day-error' : undefined}
          className={INPUT_CLASS}
        />
        {errors.day ? <FieldError id="match-day-error">{errors.day}</FieldError> : null}
      </div>

      <fieldset
        id={MATCH_DURATION_ID}
        tabIndex={-1}
        aria-describedby={errors.endAt ? 'match-duration-error' : undefined}
        className="min-w-0 space-y-1.5 focus:outline-none"
      >
        <legend className={`mb-1.5 ${LABEL_CLASS}`}>Duración</legend>
        <div className="grid grid-cols-3 gap-2">
          {MATCH_DURATIONS.map((minutes) => (
            <label key={minutes} className={CHIP_CLASS}>
              <input
                type="radio"
                name={MATCH_DURATION_ID}
                value={minutes}
                checked={duration === minutes}
                onChange={() => onDurationChange(minutes)}
                disabled={disabled}
                className="sr-only"
              />
              {MATCH_DURATION_LABELS[minutes]}
            </label>
          ))}
        </div>
        {errors.endAt ? <FieldError id="match-duration-error">{errors.endAt}</FieldError> : null}
      </fieldset>

      <fieldset
        id={MATCH_START_ID}
        tabIndex={-1}
        aria-describedby={errors.startAt ? 'match-start-error' : undefined}
        aria-busy={loading || undefined}
        className="min-w-0 space-y-3 focus:outline-none"
      >
        <legend className={`mb-1.5 ${LABEL_CLASS}`}>Inicio</legend>
        {/* El error va arriba de la grilla: al final quedaría fuera de la vista en móvil. */}
        {errors.startAt ? <FieldError id="match-start-error">{errors.startAt}</FieldError> : null}

        {!hasVenue ? <Hint>{NO_VENUE_TEXT}</Hint> : null}
        {hasVenue && dayKey === '' ? <Hint>{NO_DAY_TEXT}</Hint> : null}

        {slots.length > 0 ? (
          <>
            {loading ? (
              <div className="flex items-center gap-3">
                <div className="[&>div]:py-0">
                  <Spinner label={OCCUPANCY_LOADING_TEXT} />
                </div>
                <Hint>{OCCUPANCY_LOADING_TEXT}</Hint>
              </div>
            ) : null}
            {occupancy.status === 'error' ? (
              <Banner tone="warning" role="alert" onRetry={onRetryOccupancy}>
                {OCCUPANCY_ERROR_TEXT}
              </Banner>
            ) : null}
            {occupancy.status === 'ready' && dayBlocks.length === 0 ? <Hint>{OCCUPANCY_EMPTY_TEXT}</Hint> : null}
            {dayBlocks.length > 0 ? (
              <ul aria-label="Horarios ocupados" className="flex flex-wrap gap-1.5">
                {dayBlocks.map((block) => (
                  <li key={`${block.startAt}-${block.endAt}`}>
                    <span className="inline-flex rounded-full bg-losa px-2.5 py-0.5 text-sm font-semibold text-asfalto">
                      {occupiedLabel(block)}
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}

            {SLOT_GROUPS.filter((group) => group.id !== 'madrugada').map((group) => renderGroup(group.id, group.label))}

            {madrugadaOpen ? (
              renderGroup('madrugada', 'Madrugada')
            ) : (
              <button
                type="button"
                onClick={() => setShowMadrugada(true)}
                aria-expanded={false}
                className={buttonClass('link')}
              >
                Ver madrugada
              </button>
            )}
          </>
        ) : null}

      </fieldset>
    </fieldset>
  )
}
