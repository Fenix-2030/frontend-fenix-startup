import { useId } from 'react'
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
  /** Mensaje de error por campo: se muestra bajo el input (cono, role=alert). */
  error?: string
  /** Hint visible solo cuando no hay error. */
  hint?: string
  disabled?: boolean
  /** Textarea en lugar de input (p. ej. dirección). */
  multiline?: boolean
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
  error,
  hint,
  disabled = false,
  multiline = false,
}: FormFieldProps) {
  const errorId = useId()
  const hintId = useId()
  const describedBy = error ? errorId : hint ? hintId : undefined

  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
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
          className={TEXTAREA_CLASS}
        />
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
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={INPUT_CLASS}
        />
      )}
      {hint && !error ? <Hint id={hintId}>{hint}</Hint> : null}
      {error ? <FieldError id={errorId}>{error}</FieldError> : null}
    </div>
  )
}
