import { useId, useState } from 'react'
import '../styles/pizarraForm.css'
import { FieldError, Hint, Label } from './ui/Field'
import { INPUT_CLASS, TEXTAREA_CLASS } from './ui/styles'

export interface FormFieldProps {
  id: string
  name: string
  label: string
  type?: 'text' | 'email' | 'password' | 'number'
  value: string
  onChange: (value: string) => void
  autoComplete?: string
  placeholder?: string
  maxLength?: number
  /** Teclado en pantalla (p. ej. `numeric` para montos). Solo en el input de una línea. */
  inputMode?: 'text' | 'numeric' | 'decimal' | 'tel' | 'email' | 'url' | 'search'
  /** Mensaje de error por campo: se muestra bajo el input (cono, role=alert). */
  error?: string
  /** Hint visible solo cuando no hay error. */
  hint?: string
  disabled?: boolean
  /** Textarea en lugar de input (p. ej. dirección). */
  multiline?: boolean
  showPasswordToggle?: boolean
  passwordToggleLabel?: string
  /**
   * SCRUM-132 (D-a) · Variante opt-in con clases Pizarra (`pzl-*`, `pzc-*`). Solo cambia clases: ids,
   * aria-* y role del error quedan iguales. Requiere montarse en `.pz-app.pzc` (tokens `--pz-*`) con
   * lanzar.css (base `.pzl-field`/`.pzl-input`/`.pzl-error`). Sus estados (error, disabled, textarea)
   * vienen de styles/pizarraForm.css, que importa este archivo (SCRUM-137): no dependen de AuthLayout.
   */
  variant?: 'pizarra'
}

export function FormField({
  id,
  name,
  label,
  type = 'text',
  value,
  onChange,
  autoComplete,
  placeholder,
  maxLength,
  inputMode,
  error,
  hint,
  disabled = false,
  multiline = false,
  showPasswordToggle = false,
  passwordToggleLabel = label.toLowerCase(),
  variant,
}: FormFieldProps) {
  const errorId = useId()
  const hintId = useId()
  const [passwordVisible, setPasswordVisible] = useState(false)
  const describedBy = error ? errorId : hint ? hintId : undefined
  const pizarra = variant === 'pizarra'
  const canTogglePassword = showPasswordToggle && type === 'password'

  return (
    <div className={pizarra ? 'pzl-field' : 'space-y-1.5'}>
      {pizarra ? (
        <label htmlFor={id} className="pzc-label">
          {label}
        </label>
      ) : (
        <Label htmlFor={id}>{label}</Label>
      )}
      {multiline ? (
        <textarea
          id={id}
          name={name}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder={placeholder}
          maxLength={maxLength}
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={pizarra ? 'pzl-input pza-textarea' : TEXTAREA_CLASS}
        />
      ) : canTogglePassword ? (
        <div className="pza-password-control">
          <input
            id={id}
            name={name}
            type={passwordVisible ? 'text' : 'password'}
            value={value}
            onChange={(event) => onChange(event.target.value)}
            autoComplete={autoComplete}
            placeholder={placeholder}
            maxLength={maxLength}
            inputMode={inputMode}
            disabled={disabled}
            aria-invalid={error ? true : undefined}
            aria-describedby={describedBy}
            className={pizarra ? 'pzl-input pza-password-input' : `${INPUT_CLASS} pza-password-input`}
          />
          <button
            type="button"
            className="pza-password-toggle"
            aria-label={`${passwordVisible ? 'Ocultar' : 'Mostrar'} ${passwordToggleLabel}`}
            aria-controls={id}
            disabled={disabled}
            onClick={() => setPasswordVisible((visible) => !visible)}
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              width="20"
              height="20"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
              <circle cx="12" cy="12" r="3" />
              {passwordVisible ? <path d="m3 3 18 18" /> : null}
            </svg>
          </button>
        </div>
      ) : (
        <input
          id={id}
          name={name}
          type={type}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          autoComplete={autoComplete}
          placeholder={placeholder}
          maxLength={maxLength}
          inputMode={inputMode}
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={pizarra ? 'pzl-input' : INPUT_CLASS}
        />
      )}
      {hint && !error ? (
        pizarra ? (
          <p id={hintId} className="pzc-muted">
            {hint}
          </p>
        ) : (
          <Hint id={hintId}>{hint}</Hint>
        )
      ) : null}
      {error ? (
        pizarra ? (
          <p id={errorId} role="alert" className="pzl-error">
            {error}
          </p>
        ) : (
          <FieldError id={errorId}>{error}</FieldError>
        )
      ) : null}
    </div>
  )
}
