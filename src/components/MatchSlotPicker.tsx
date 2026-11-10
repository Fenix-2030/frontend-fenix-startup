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

export const MATCH_DAY_ID = 'match-day'
export const MATCH_DURATION_ID = 'match-duration'
export const MATCH_START_ID = 'match-start'

export const OCCUPANCY_LOADING_TEXT = 'Cargando horarios…'
export const OCCUPANCY_EMPTY_TEXT = 'La cancha no tiene partidos confirmados este día'
export const OCCUPANCY_ERROR_TEXT =
  'No pudimos ver la ocupación de la cancha. Puedes elegir igual; si el horario está tomado te avisaremos al enviar.'
const NO_VENUE_TEXT = 'Elige una cancha para ver sus horarios.'
const NO_DAY_TEXT = 'Elige el día para ver los horarios.'

/** Etiqueta visible de un inicio que choca con un confirmado (SPEC SCRUM-78 §6). */
export const SLOT_TAKEN_TAG = 'Tomado'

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
 * Paso "Horario" (SCRUM-63, re-vestido en Pizarra por SCRUM-80; estilos en lanzar.css): día, duración (60/90/120) y grilla de inicios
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
  // null = automático (cerrada salvo que el inicio elegido esté ahí); true/false = lo eligió la persona.
  const [showMadrugada, setShowMadrugada] = useState<boolean | null>(null)
  const loading = occupancy.status === 'loading'
  const blocks = occupancy.status === 'ready' ? occupancy.blocks : []
  const dayBlocks = occupancy.status === 'ready' ? blocksForDay(blocks, dayKey) : []
  const slots = hasVenue && dayKey !== '' ? buildDaySlots(dayKey) : []
  const selectedSlot = slots.find((slot) => slot.start.toISOString() === selectedStart)
  // La madrugada se abre sola si el inicio elegido está ahí.
  const madrugadaOpen = showMadrugada ?? selectedSlot?.group === 'madrugada'

  function renderChip(slot: DaySlot) {
    const iso = slot.start.toISOString()
    const availability: SlotAvailability = slotAvailability(slot.start, duration, blocks, now)
    const reason = availabilityLabel(availability, dayKey)
    const descId = `match-start-desc-${slot.minutes}`
    return (
      <li key={iso}>
        <label className="pzl-chip" data-off={availability.disabled ? '' : undefined}>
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
            className="pzc-sr"
          />
          <span className="pzl-chip__time">{slot.label}</span>
          {availability.disabled && availability.reason === 'busy' ? (
            <span className="pzl-chip__tag" aria-hidden="true">
              {SLOT_TAKEN_TAG}
            </span>
          ) : null}
        </label>
        {reason ? (
          <span id={descId} className="pzc-sr">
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
      <div key={groupId} id={`match-start-panel-${groupId}`} className="pzl-field">
        <p id={headingId} className="pzc-label">
          {label}
        </p>
        <ul aria-labelledby={headingId} className="pzl-chips">
          {groupSlots.map(renderChip)}
        </ul>
      </div>
    )
  }

  return (
    <fieldset className="pzl-field pzl-panel">
      <legend className="pzc-sr">Horario</legend>

      <div className="pzl-field">
        <label htmlFor={MATCH_DAY_ID} className="pzc-label">
          Día
        </label>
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
          className="pzl-input"
        />
        {errors.day ? (
          <p id="match-day-error" className="pzl-error">
            {errors.day}
          </p>
        ) : null}
      </div>

      <fieldset
        id={MATCH_DURATION_ID}
        tabIndex={-1}
        aria-describedby={errors.endAt ? 'match-duration-error' : undefined}
        className="pzl-field"
      >
        <legend className="pzc-label">Duración</legend>
        <div className="pzl-chips pzl-chips--3">
          {MATCH_DURATIONS.map((minutes) => (
            <label key={minutes} className="pzl-chip">
              <input
                type="radio"
                name={MATCH_DURATION_ID}
                value={minutes}
                checked={duration === minutes}
                onChange={() => onDurationChange(minutes)}
                disabled={disabled}
                className="pzc-sr"
              />
              {MATCH_DURATION_LABELS[minutes]}
            </label>
          ))}
        </div>
        {errors.endAt ? (
          <p id="match-duration-error" className="pzl-error">
            {errors.endAt}
          </p>
        ) : null}
      </fieldset>

      <fieldset
        id={MATCH_START_ID}
        tabIndex={-1}
        aria-describedby={errors.startAt ? 'match-start-error' : undefined}
        aria-busy={loading || undefined}
        className="pzl-field pzl-panel"
      >
        <legend className="pzc-label">Inicio</legend>
        {/* El error va arriba de la grilla: al final quedaría fuera de la vista en móvil. */}
        {errors.startAt ? (
          <p id="match-start-error" className="pzl-error">
            {errors.startAt}
          </p>
        ) : null}

        {!hasVenue ? <p className="pzc-muted">{NO_VENUE_TEXT}</p> : null}
        {hasVenue && dayKey === '' ? <p className="pzc-muted">{NO_DAY_TEXT}</p> : null}

        {slots.length > 0 ? (
          <>
            {loading ? (
              <p role="status" aria-label={OCCUPANCY_LOADING_TEXT} className="pzc-muted">
                {OCCUPANCY_LOADING_TEXT}
              </p>
            ) : null}
            {occupancy.status === 'error' ? (
              <div role="alert" className="pzl-alert">
                <p className="pzl-alert__text">{OCCUPANCY_ERROR_TEXT}</p>
                <button type="button" onClick={onRetryOccupancy} className="pzl-alert__action">
                  Reintentar
                </button>
              </div>
            ) : null}
            {occupancy.status === 'ready' && dayBlocks.length === 0 ? (
              <p className="pzc-muted">{OCCUPANCY_EMPTY_TEXT}</p>
            ) : null}
            {dayBlocks.length > 0 ? (
              <ul aria-label="Horarios ocupados" className="pzl-busy">
                {dayBlocks.map((block) => (
                  <li key={`${block.startAt}-${block.endAt}`}>{occupiedLabel(block)}</li>
                ))}
              </ul>
            ) : null}

            {SLOT_GROUPS.filter((group) => group.id !== 'madrugada').map((group) => renderGroup(group.id, group.label))}

            {madrugadaOpen ? renderGroup('madrugada', 'Madrugada') : null}
            <button
              type="button"
              onClick={() => setShowMadrugada(!madrugadaOpen)}
              aria-expanded={madrugadaOpen}
              aria-controls="match-start-panel-madrugada"
              className="pzl-link"
            >
              {madrugadaOpen ? 'Ocultar madrugada' : 'Ver madrugada'}
            </button>
          </>
        ) : null}

      </fieldset>
    </fieldset>
  )
}
