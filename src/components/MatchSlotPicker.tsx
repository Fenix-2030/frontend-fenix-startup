import type { ChangeEvent } from 'react'
import { useMotionMode } from '../features/canchas/useMotionMode'
import {
  PICK_EMPTY_TEXT,
  alternativeBlock,
  defaultBlock,
  freeByGroup,
  pickText,
  shortDayLabel,
  shorterDurationWithFree,
  stripDays,
  stripMonths,
} from '../features/desafios/cuando'
import { SLOT_HONEST_NOTE } from '../features/desafios/lanzar'
import { crewAt, crewFit, dayCrew, dayCrewAria, dayLine, startLine } from '../features/gestion/gestion'
import type { Crew } from '../features/gestion/gestion'
import type { VenueOccupancyState } from '../hooks/useVenueOccupancy'
import {
  MATCH_DURATIONS,
  MATCH_DURATION_LABELS,
  SLOT_GROUPS,
  SLOT_PAST_LABEL,
  addDaysToKey,
  availabilityLabel,
  buildDaySlots,
  slotAvailability,
} from '../utils/matchSlots'
import type { DaySlot, MatchDuration, SlotGroupId } from '../utils/matchSlots'
import { Tabs } from './ui/Tabs'

export const MATCH_DAY_ID = 'match-day'
export const MATCH_DURATION_ID = 'match-duration'
export const MATCH_START_ID = 'match-start'
const START_PANEL_ID = 'match-start-panel'

export const OCCUPANCY_LOADING_TEXT = 'Cargando horarios…'
export const OCCUPANCY_ERROR_TEXT =
  'No pudimos ver la ocupación de la cancha. Puedes elegir igual; si el horario está tomado te avisaremos al enviar.'
const NO_VENUE_TEXT = 'Elige una cancha para ver sus horarios.'

/** Etiqueta visible de un inicio que choca con un confirmado (SPEC SCRUM-78 §6). */
export const SLOT_TAKEN_TAG = 'Tomado'

/** Rango de cada bloque para el nombre de su lista ("Inicios de la noche, de 18:00 a 23:00"). */
const BLOCK_RANGES: Record<SlotGroupId, string> = {
  manana: 'de 08:00 a 11:30',
  tarde: 'de 12:00 a 17:30',
  noche: 'de 18:00 a 23:00',
}
const BLOCK_IDS = SLOT_GROUPS.map((group) => group.id)
const BLOCK_LABELS = Object.fromEntries(SLOT_GROUPS.map((group) => [group.id, group.label])) as Record<SlotGroupId, string>

export interface MatchSlotPickerErrors {
  day?: string
  startAt?: string
  endAt?: string
}

export interface MatchSlotPickerProps {
  /** "YYYY-MM-DD" en Chile. */
  dayKey: string
  minDay: string
  maxDay: string
  onDayChange: (dayKey: string) => void
  duration: number
  onDurationChange: (minutes: number) => void
  /** ISO UTC del inicio elegido (válido) o ''. */
  selectedStart: string
  onStartChange: (iso: string) => void
  /** Bloque que eligió la persona (`null` = el de por defecto). */
  block: SlotGroupId | null
  onBlockChange: (block: SlotGroupId) => void
  /** true cuando ya hay cancha: sin cancha no se muestra la grilla. */
  hasVenue: boolean
  occupancy: VenueOccupancyState
  onRetryOccupancy: () => void
  errors: MatchSlotPickerErrors
  disabled?: boolean
  now: Date
  /**
   * SCRUM-236: disponibilidad del equipo. Con ella, cada día y cada hora muestran cuántos pueden;
   * sin ella (`null`), el paso es el de la vista normal.
   */
  crew?: Crew | null
}

/**
 * Paso "¿Cuándo se juega?" (SCRUM-165, brief SCRUM-164 en Pizarra; estilos en lanzar.css y cuando.css):
 * tira de 14 días, duración (60/90/120) y los inicios de 08:00 a 23:00 en pestañas Mañana · Tarde ·
 * Noche con el contador de libres. Día, duración e inicio son radiogroups nativos (las flechas mueven
 * la selección); los bloques usan `Tabs` (roving tabindex). Debajo, el resumen de la elección con
 * aria-live y el aviso honesto.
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
  block,
  onBlockChange,
  hasVenue,
  occupancy,
  onRetryOccupancy,
  errors,
  disabled = false,
  now,
  crew = null,
}: MatchSlotPickerProps) {
  const mode = useMotionMode()
  const loading = occupancy.status === 'loading'
  const ready = occupancy.status === 'ready'
  const blocks = ready ? occupancy.blocks : []
  const days = stripDays(minDay, maxDay, now)
  const slots = hasVenue ? buildDaySlots(dayKey) : []
  const selectedSlot = slots.find((slot) => slot.start.toISOString() === selectedStart) ?? null
  const free = ready ? freeByGroup(slots, duration, blocks, now) : null
  const openBlock = block ?? defaultBlock(dayKey, selectedSlot?.group ?? null, free)
  const dayEmpty = free !== null && slots.length > 0 && BLOCK_IDS.every((id) => free[id] === 0)

  function focusStart(): void {
    document.getElementById(MATCH_START_ID)?.focus()
  }

  function onDayInput(event: ChangeEvent<HTMLInputElement>): void {
    const input = event.currentTarget
    onDayChange(input.value)
    // Con el teclado (flechas) el día enfocado se lleva a la vista; sin animación en la versión 2D.
    const chip = input.closest('label')
    if (document.activeElement === input && chip && typeof chip.scrollIntoView === 'function') {
      chip.scrollIntoView({ inline: 'nearest', block: 'nearest', behavior: mode === '2d' ? 'auto' : 'smooth' })
    }
  }

  function renderChip(slot: DaySlot) {
    const iso = slot.start.toISOString()
    const availability = slotAvailability(slot.start, duration, blocks, now)
    const reason = availabilityLabel(availability, dayKey)
    const past = availability.disabled && availability.reason === 'past'
    const descId = `match-start-desc-${slot.minutes}`
    // SCRUM-236: cuántos del equipo pueden en la franja de esa hora (se lee en voz en el resumen).
    const crewCount = crew ? crewAt(crew, dayKey, slot.minutes) : null
    return (
      <li key={iso}>
        <label
          className="pzl-chip"
          data-off={availability.disabled ? '' : undefined}
          data-past={past ? '' : undefined}
          data-loading={loading ? '' : undefined}
        >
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
          {crewCount !== null && !availability.disabled ? (
            <span className="pzl-chip__crew" aria-hidden="true">
              {crewCount === 0 ? 'nadie' : crewCount === 1 ? 'puede 1' : `pueden ${crewCount}`}
            </span>
          ) : null}
          {availability.disabled ? (
            <span className="pzl-chip__tag" aria-hidden="true">
              {past ? SLOT_PAST_LABEL : SLOT_TAKEN_TAG}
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

  function renderTab(id: SlotGroupId) {
    const count = free?.[id]
    return (
      <>
        {BLOCK_LABELS[id]}
        {loading ? (
          <span className="pzb-badge" data-loading="" aria-hidden="true">
            00
          </span>
        ) : null}
        {count !== undefined ? (
          <>
            <span className="pzb-badge" data-zero={count === 0 ? '' : undefined} aria-hidden="true">
              {count}
            </span>
            <span className="pzc-sr">, {count === 1 ? '1 horario libre' : `${count} horarios libres`}</span>
          </>
        ) : null}
      </>
    )
  }

  function renderEmptyDay() {
    const nextDay = addDaysToKey(dayKey, 1)
    const shorter = shorterDurationWithFree(slots, duration, blocks, now)
    return (
      <div className="pzl-empty" role="status">
        <p className="pzl-empty__title">No quedan horarios libres el {shortDayLabel(dayKey)}</p>
        <p className="pzc-muted">
          La cancha tiene partidos confirmados todo el día con {MATCH_DURATION_LABELS[duration as MatchDuration]}.
        </p>
        <div className="pzl-empty__actions">
          {nextDay <= maxDay ? (
            <button
              type="button"
              className="pzc-secondary"
              onClick={() => {
                onDayChange(nextDay)
                focusStart()
              }}
            >
              Ver {shortDayLabel(nextDay)}
            </button>
          ) : null}
          {shorter !== null ? (
            <button
              type="button"
              className="pzc-secondary"
              onClick={() => {
                onDurationChange(shorter)
                focusStart()
              }}
            >
              Probar {MATCH_DURATION_LABELS[shorter as MatchDuration]}
            </button>
          ) : null}
        </div>
      </div>
    )
  }

  function renderPanel() {
    if (dayEmpty) {
      return renderEmptyDay()
    }
    const label = BLOCK_LABELS[openBlock].toLowerCase()
    // Bloque sin libres (el día sí tiene: si no, se muestra el aviso de día lleno): se ofrece el que más tiene.
    const alt = free !== null && free[openBlock] === 0 ? alternativeBlock(openBlock, free) : null
    return (
      <>
        {loading ? (
          <p role="status" aria-label={OCCUPANCY_LOADING_TEXT} className="pzc-muted">
            {OCCUPANCY_LOADING_TEXT}
          </p>
        ) : null}
        {free !== null && alt !== null ? (
          <p role="status" className="pzc-muted">
            Sin horarios libres en la {label}.{' '}
            <button type="button" className="pzl-link" onClick={() => onBlockChange(alt)}>
              Ver {BLOCK_LABELS[alt]} ({free[alt]})
            </button>
          </p>
        ) : null}
        <ul className="pzl-chips pzl-chips--starts" aria-label={`Inicios de la ${label}, ${BLOCK_RANGES[openBlock]}`}>
          {slots.filter((slot) => slot.group === openBlock).map(renderChip)}
        </ul>
      </>
    )
  }

  const pick = selectedSlot ? pickText(dayKey, selectedSlot.start, duration) : null
  // SCRUM-236: bajo los días, la mejor franja del día elegido; en el resumen, los de la hora elegida.
  const crewLine = crew ? dayLine(crew, dayKey) : null
  const startCrewLine = crew && selectedSlot ? startLine(crew, dayKey, selectedSlot.minutes, selectedSlot.label) : null

  return (
    <>
      {occupancy.status === 'error' ? (
        <div role="alert" className="pzl-alert">
          <p className="pzl-alert__text">{OCCUPANCY_ERROR_TEXT}</p>
          <button type="button" onClick={onRetryOccupancy} className="pzl-alert__action">
            Reintentar
          </button>
        </div>
      ) : null}

      <fieldset
        id={MATCH_DAY_ID}
        tabIndex={-1}
        aria-describedby={errors.day ? 'match-day-error' : undefined}
        className="pzl-field"
      >
        <legend className="pzc-label pzl-legend-row">
          Día{' '}
          <span className="pzl-legend-row__aside" aria-hidden="true">
            {stripMonths(days)}
          </span>
        </legend>
        <div className="pzl-days">
          {days.map((day) => {
            const people = crew ? dayCrew(crew, day.key) : null
            return (
              <label
                key={day.key}
                className="pzl-day"
                data-weekend={day.weekend ? '' : undefined}
                data-crew={crew && people ? (crewFit(people.count, crew.needed) ?? 'sin-formato') : undefined}
              >
                <input
                  type="radio"
                  name={MATCH_DAY_ID}
                  value={day.key}
                  checked={dayKey === day.key}
                  onChange={onDayInput}
                  disabled={disabled}
                  aria-label={
                    crew && people ? `${day.ariaLabel}, ${dayCrewAria(people.count, crew.needed)}` : day.ariaLabel
                  }
                  className="pzc-sr"
                />
                <span className="pzl-day__wd" aria-hidden="true">
                  {day.weekdayShort}
                </span>
                <span className="pzl-day__num" aria-hidden="true">
                  {day.dayNumber}
                </span>
                {people ? (
                  <span className="pzl-day__crew" aria-hidden="true">
                    {people.count}
                  </span>
                ) : null}
              </label>
            )
          })}
        </div>
        {crewLine ? (
          <p className="pzg-crew">{crewLine}</p>
        ) : null}
        {errors.day ? (
          <p id="match-day-error" className="pzl-error">
            {errors.day}
          </p>
        ) : null}
      </fieldset>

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
        className="pzl-field"
      >
        <legend className="pzc-label">Inicio</legend>
        {/* El error va arriba de la grilla: al final quedaría fuera de la vista en móvil. */}
        {errors.startAt ? (
          <p id="match-start-error" className="pzl-error">
            {errors.startAt}
          </p>
        ) : null}

        {!hasVenue ? <p className="pzc-muted">{NO_VENUE_TEXT}</p> : null}

        {slots.length > 0 ? (
          <>
            <Tabs
              label="Bloque del día"
              items={BLOCK_IDS}
              selected={openBlock}
              onSelect={onBlockChange}
              tabId={(id) => `match-start-tab-${id}`}
              panelId={() => START_PANEL_ID}
              renderTab={renderTab}
              className="pzb-tabs pzl-blocks"
              tabClassName="pzb-tab"
            />
            <div
              key={openBlock}
              id={START_PANEL_ID}
              role="tabpanel"
              aria-labelledby={`match-start-tab-${openBlock}`}
              aria-busy={loading || undefined}
              className="pzl-block-panel"
            >
              {renderPanel()}
            </div>
          </>
        ) : null}
      </fieldset>

      {dayEmpty ? null : (
        <div className="pzl-pick" aria-live="polite" data-empty={pick ? undefined : ''}>
          {pick ? (
            <>
              <span className="pzl-pick__main">{pick.main}</span>
              {pick.nextDay ? <span className="pzl-pick__next">{pick.nextDay}</span> : null}
              {startCrewLine ? <span className="pzl-pick__crew">{startCrewLine}</span> : null}
            </>
          ) : (
            <span>{PICK_EMPTY_TEXT}</span>
          )}
        </div>
      )}
      <p className="pzl-note">{SLOT_HONEST_NOTE}</p>
    </>
  )
}
