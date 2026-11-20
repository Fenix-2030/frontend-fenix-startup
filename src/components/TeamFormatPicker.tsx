import { useId } from 'react'
import { FOOTBALL_FORMATS, FORMAT_CODES, perSideLabel } from '../constants/formats'
import type { FootballFormat } from '../constants/formats'
import { FIELD_ERROR_CLASS, HINT_CLASS, LABEL_CLASS } from './ui/styles'

export const TEAM_FORMAT_LABEL = '¿Qué juegan?'
export const TEAM_FORMAT_HINT = 'Define cuántos cupos tiene tu pizarra. Puedes cambiarlo después.'

export interface TeamFormatPickerProps {
  /** id del grupo: los forms enfocan `#id` ante un error. También es el `name` de los radios. */
  id?: string
  /** `null` = ninguno elegido (equipo anterior al formato: no se le inventa uno). */
  value: FootballFormat | null
  onChange: (format: FootballFormat) => void
  disabled?: boolean
  error?: string
  /**
   * `pizarra`: tarjetas del artboard "Crear equipo" (requiere `.pz-app.pzc` + equipos.css).
   * Sin la prop: aspecto Multicancha, para el modal "Editar equipo".
   */
  variant?: 'pizarra'
}

const DEFAULT_CARD =
  'relative flex min-h-16 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-cancha border-2 px-1 py-2 text-center has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-cancha has-disabled:cursor-not-allowed has-disabled:opacity-60'

/**
 * SCRUM-221 · "¿Qué juegan?": F5 / F7 / F11 como radiogroup nativo (un radio por tarjeta dentro de
 * su `label`). Tab entra al grupo y las flechas mueven la selección; la tarjeta entera es el
 * objetivo táctil. La elegida va en amarillo (Pizarra) o en asfalto (Multicancha).
 */
export function TeamFormatPicker({ id = 'format', value, onChange, disabled = false, error, variant }: TeamFormatPickerProps) {
  const legendId = useId()
  const hintId = useId()
  const errorId = useId()
  const pizarra = variant === 'pizarra'

  return (
    <fieldset
      id={id}
      role="radiogroup"
      tabIndex={-1}
      aria-labelledby={legendId}
      aria-describedby={error ? `${hintId} ${errorId}` : hintId}
      aria-invalid={error ? true : undefined}
      className={pizarra ? 'pzl-field pze-format-field' : 'space-y-1.5'}
    >
      <legend id={legendId} className={pizarra ? 'pzc-label' : LABEL_CLASS}>
        {TEAM_FORMAT_LABEL}
      </legend>
      <div className={pizarra ? 'pze-formats' : 'grid grid-cols-3 gap-2'}>
        {FOOTBALL_FORMATS.map((format) => {
          const checked = value === format
          return (
            <label
              key={format}
              className={
                pizarra
                  ? 'pze-format'
                  : `${DEFAULT_CARD} ${checked ? 'border-asfalto bg-asfalto text-white' : 'border-tiza bg-superficie text-asfalto hover:border-asfalto'}`
              }
            >
              <input
                type="radio"
                name={id}
                value={format}
                checked={checked}
                onChange={() => onChange(format)}
                disabled={disabled}
                className={pizarra ? 'pzc-sr' : 'sr-only'}
              />
              {/* El espacio separa las dos líneas en el nombre accesible ("F7 7 por lado"). */}
              <span className={pizarra ? 'pze-format__code' : 'text-t3 titulo'}>{FORMAT_CODES[format]}</span>{' '}
              <span className={pizarra ? 'pze-format__meta' : `text-sm ${checked ? 'text-white' : 'text-tiza'}`}>
                {perSideLabel(format)}
              </span>
            </label>
          )
        })}
      </div>
      <p id={hintId} className={pizarra ? 'pzc-muted' : HINT_CLASS}>
        {TEAM_FORMAT_HINT}
      </p>
      {error ? (
        <p id={errorId} role="alert" className={pizarra ? 'pzl-error' : FIELD_ERROR_CLASS}>
          {error}
        </p>
      ) : null}
    </fieldset>
  )
}
