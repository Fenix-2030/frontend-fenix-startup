import { useId } from 'react'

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
  /** Mensaje de error por campo: se muestra bajo el input en red-600. */
  error?: string
  /** Hint visible solo cuando no hay error. */
  hint?: string
  disabled?: boolean
  /** Textarea en lugar de input (p. ej. dirección). */
  multiline?: boolean
}

const BASE_CLASS =
  'w-full rounded-md border border-gray-300 bg-white px-3 text-base text-gray-900 placeholder:text-gray-400 focus:border-indigo-600 focus:outline-2 focus:outline-indigo-600 disabled:bg-gray-100'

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
    <div className="space-y-1">
      <label htmlFor={id} className="block text-sm font-medium text-gray-700">
        {label}
      </label>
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
          className={`min-h-24 py-2 ${BASE_CLASS}`}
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
          className={`h-11 ${BASE_CLASS}`}
        />
      )}
      {hint && !error ? (
        <p id={hintId} className="text-sm text-gray-500">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={errorId} role="alert" className="text-sm text-red-600">
          {error}
        </p>
      ) : null}
    </div>
  )
}
