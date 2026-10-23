import { useEffect, useId, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { useComunas } from '../hooks/useComunas'
import { COMUNAS_MAX, normalizeComunaText } from '../services/comunas'
import type { Comuna } from '../services/comunas'

export interface ComunaPickerProps {
  /** id del input (combobox): los forms enfocan `#id` ante un error de validación. */
  id: string
  label: string
  /** Ids de comunas elegidas (en modo `single`, 0 o 1). */
  value: string[]
  onChange: (ids: string[]) => void
  error?: string
  /** Ayuda visible cuando no hay error. */
  hint?: string
  disabled?: boolean
  /** Selección única (canchas): elegir otra comuna reemplaza la actual. */
  single?: boolean
  /** Comunas ya conocidas (p. ej. del perfil) para mostrar nombres antes de que cargue el catálogo. */
  knownComunas?: readonly Comuna[]
}

export const MAX_COMUNAS_MESSAGE = `Máximo ${COMUNAS_MAX} comunas`
export const COMUNAS_LOAD_ERROR = 'No pudimos cargar las comunas'

const INPUT_CLASS =
  'h-11 w-full rounded-md border border-gray-300 bg-white px-3 text-base text-gray-900 placeholder:text-gray-400 focus:border-indigo-600 focus:outline-2 focus:outline-indigo-600 disabled:bg-gray-100'

/**
 * Selector de comunas (SCRUM-48): combobox accesible (WAI-ARIA combobox +
 * listbox con aria-activedescendant). Filtra sin distinguir tildes ni
 * mayúsculas, muestra las elegidas como chips con botón de quitar y, en modo
 * múltiple, limita a 5 (opciones deshabilitadas + anuncio aria-live).
 *
 * Teclado: ↓/↑ abren y recorren · Enter elige/quita la opción activa ·
 * Escape cierra la lista (o limpia la búsqueda) · Backspace con la búsqueda
 * vacía quita la última comuna.
 */
export function ComunaPicker({
  id,
  label,
  value,
  onChange,
  error,
  hint,
  disabled = false,
  single = false,
  knownComunas,
}: ComunaPickerProps) {
  const { state, retry } = useComunas()
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(-1)
  const [announcement, setAnnouncement] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  const listboxId = useId()
  const counterId = useId()
  const hintId = useId()
  const errorId = useId()
  const optionIdPrefix = useId()

  const catalog = useMemo(() => (state.status === 'ready' ? state.comunas : []), [state])
  const names = useMemo(() => {
    const map = new Map<string, string>()
    for (const comuna of knownComunas ?? []) {
      map.set(comuna.id, comuna.nombre)
    }
    for (const comuna of catalog) {
      map.set(comuna.id, comuna.nombre)
    }
    return map
  }, [catalog, knownComunas])

  const filtered = useMemo(() => {
    const needle = normalizeComunaText(query)
    if (needle === '') {
      return catalog
    }
    return catalog.filter((comuna) => normalizeComunaText(comuna.nombre).includes(needle))
  }, [catalog, query])

  const max = single ? 1 : COMUNAS_MAX
  const atMax = !single && value.length >= max
  const ready = state.status === 'ready'
  const inputDisabled = disabled || !ready
  const listOpen = open && ready && filtered.length > 0
  const optionId = (comunaId: string) => `${optionIdPrefix}-${comunaId}`
  const activeOption = listOpen && activeIndex >= 0 ? filtered[activeIndex] : undefined

  const activeOptionId = activeOption ? optionId(activeOption.id) : undefined

  useEffect(() => {
    if (activeOptionId) {
      // jsdom no implementa scrollIntoView: llamada opcional.
      document.getElementById(activeOptionId)?.scrollIntoView?.({ block: 'nearest' })
    }
  }, [activeOptionId])

  function nameOf(comunaId: string): string {
    return names.get(comunaId) ?? comunaId
  }

  /** aria-live no relee un texto idéntico: se alterna un espacio duro para forzar el anuncio. */
  function announce(message: string): void {
    setAnnouncement((current) => (current === message ? `${message}\u00a0` : message))
  }

  function isOptionDisabled(comuna: Comuna): boolean {
    return atMax && !value.includes(comuna.id)
  }

  function remove(comunaId: string): void {
    onChange(value.filter((item) => item !== comunaId))
    announce(`${nameOf(comunaId)} quitada`)
  }

  function select(comuna: Comuna): void {
    if (single) {
      onChange([comuna.id])
      announce(`${comuna.nombre} seleccionada`)
      setQuery('')
      setOpen(false)
      setActiveIndex(-1)
      return
    }
    if (value.includes(comuna.id)) {
      remove(comuna.id)
    } else if (atMax) {
      // La opción está deshabilitada: no se agrega, pero la búsqueda se limpia igual.
      announce(MAX_COMUNAS_MESSAGE)
    } else {
      const next = [...value, comuna.id]
      onChange(next)
      announce(
        next.length >= max ? `${comuna.nombre} agregada. ${MAX_COMUNAS_MESSAGE}` : `${comuna.nombre} agregada`,
      )
    }
    // Multi: la lista sigue abierta; la búsqueda se limpia y la opción queda activa.
    setQuery('')
    setActiveIndex(catalog.findIndex((item) => item.id === comuna.id))
  }

  function openList(index: number): void {
    setOpen(true)
    setActiveIndex(index)
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>): void {
    const count = filtered.length
    switch (event.key) {
      case 'ArrowDown': {
        event.preventDefault()
        if (!listOpen) {
          openList(count > 0 ? 0 : -1)
        } else if (count > 0) {
          setActiveIndex((index) => (index + 1) % count)
        }
        return
      }
      case 'ArrowUp': {
        event.preventDefault()
        if (!listOpen) {
          openList(count - 1)
        } else if (count > 0) {
          setActiveIndex((index) => (index <= 0 ? count - 1 : index - 1))
        }
        return
      }
      case 'Enter': {
        // Con la lista abierta, Enter elige. Con texto en la búsqueda (haya o no
        // coincidencias) Enter NUNCA envía el formulario: solo con la búsqueda vacía.
        if (listOpen) {
          event.preventDefault()
          if (activeOption) {
            select(activeOption)
          }
        } else if (query.trim() !== '') {
          event.preventDefault()
        }
        return
      }
      case 'Escape': {
        // Con la lista visible la cierra; si no, limpia la búsqueda. stopPropagation:
        // un Modal padre no debe cerrarse con este Escape.
        if (listOpen) {
          event.preventDefault()
          event.stopPropagation()
          setOpen(false)
          setActiveIndex(-1)
        } else if (query !== '') {
          event.preventDefault()
          event.stopPropagation()
          setQuery('')
          setOpen(false)
        }
        return
      }
      case 'Backspace': {
        if (query === '' && value.length > 0) {
          remove(value[value.length - 1])
        }
        return
      }
      case 'Tab': {
        setOpen(false)
        return
      }
      default:
    }
  }

  // Catálogo caído: el input queda deshabilitado (no enfocable), así que el `id` del campo
  // pasa al botón "Reintentar". Los forms enfocan `#id` ante un error y el foco no se pierde.
  const loadFailed = state.status === 'error'
  const inputId = loadFailed ? `${id}-input` : id

  const describedBy = [single ? null : counterId, error ? errorId : hint || atMax ? hintId : null]
    .filter(Boolean)
    .join(' ')

  return (
    <div className="space-y-1">
      <div className="flex items-baseline justify-between gap-2">
        <label htmlFor={id} className="block text-sm font-medium text-gray-700">
          {label}
        </label>
        {single ? null : (
          <span id={counterId} className="shrink-0 text-sm text-gray-500">
            <span aria-hidden="true">
              {value.length}/{max}
            </span>
            <span className="sr-only">
              {value.length} de {max} comunas elegidas
            </span>
          </span>
        )}
      </div>

      {value.length > 0 ? (
        <ul aria-label={single ? 'Comuna elegida' : 'Comunas elegidas'} className="flex flex-wrap gap-1.5">
          {value.map((comunaId) => (
            <li key={comunaId}>
              <span className="inline-flex max-w-full items-center gap-1 rounded-full border border-indigo-100 bg-indigo-50 py-0.5 pr-1 pl-2.5 text-sm font-medium text-indigo-700">
                <span className="break-words">{nameOf(comunaId)}</span>
                <button
                  type="button"
                  aria-label={`Quitar ${nameOf(comunaId)}`}
                  disabled={disabled}
                  onClick={() => {
                    remove(comunaId)
                    inputRef.current?.focus()
                  }}
                  className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-indigo-700 hover:bg-indigo-100 focus:outline-2 focus:outline-indigo-600 disabled:opacity-60"
                >
                  <span aria-hidden="true">✕</span>
                </button>
              </span>
            </li>
          ))}
        </ul>
      ) : null}

      <input
        ref={inputRef}
        id={inputId}
        aria-label={loadFailed ? label : undefined}
        type="text"
        role="combobox"
        autoComplete="off"
        aria-autocomplete="list"
        aria-expanded={listOpen}
        aria-controls={listboxId}
        aria-activedescendant={activeOptionId}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy || undefined}
        value={query}
        disabled={inputDisabled}
        placeholder={
          state.status === 'loading'
            ? 'Cargando comunas…'
            : single
              ? 'Buscá la comuna'
              : 'Buscá tu comuna'
        }
        onChange={(event) => {
          const nextQuery = event.target.value
          setQuery(nextQuery)
          setOpen(true)
          setActiveIndex(nextQuery.trim() === '' ? -1 : 0)
        }}
        onClick={() => setOpen(true)}
        onKeyDown={onKeyDown}
        onBlur={() => {
          setOpen(false)
          setActiveIndex(-1)
        }}
        className={INPUT_CLASS}
      />

      {/* El listbox existe siempre (aria-controls apunta a un nodo real); se oculta cerrado. */}
      <ul
        id={listboxId}
        role="listbox"
        aria-label={`Opciones: ${label}`}
        aria-multiselectable={single ? undefined : true}
        hidden={!listOpen}
        // mousedown (opción, padding o scrollbar) no debe robar el foco del input:
        // si no, el blur cierra la lista antes del click.
        onMouseDown={(event) => event.preventDefault()}
        className="max-h-60 overflow-y-auto rounded-md border border-gray-200 bg-white py-1 shadow-sm"
      >
        {listOpen
          ? filtered.map((comuna, index) => {
              const selected = value.includes(comuna.id)
              const optionDisabled = isOptionDisabled(comuna)
              const active = index === activeIndex
              return (
                <li
                  key={comuna.id}
                  id={optionId(comuna.id)}
                  role="option"
                  aria-selected={selected}
                  aria-disabled={optionDisabled ? true : undefined}
                  onClick={() => select(comuna)}
                  onMouseMove={() => {
                    if (!active) {
                      setActiveIndex(index)
                    }
                  }}
                  className={`flex min-h-11 cursor-pointer items-center justify-between gap-2 px-3 text-base ${
                    active ? 'bg-indigo-50' : ''
                  } ${optionDisabled ? 'cursor-not-allowed text-gray-400' : 'text-gray-900'} ${
                    selected ? 'font-semibold text-indigo-700' : ''
                  }`}
                >
                  <span>{comuna.nombre}</span>
                  {selected ? (
                    <span aria-hidden="true" className="text-indigo-600">
                      ✓
                    </span>
                  ) : null}
                </li>
              )
            })
          : null}
      </ul>

      {open && ready && filtered.length === 0 ? (
        <p className="text-sm text-gray-500">No encontramos comunas con ese nombre</p>
      ) : null}

      {state.status === 'loading' ? (
        <p role="status" className="text-sm text-gray-500">
          Cargando comunas…
        </p>
      ) : null}

      {state.status === 'error' ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600"
        >
          <span>{COMUNAS_LOAD_ERROR}</span>
          <button
            type="button"
            id={id}
            // aria-label explícito: el <label for={id}> no debe renombrar el botón.
            aria-label="Reintentar"
            onClick={retry}
            className="rounded-md border border-red-300 bg-white px-3 py-1 font-medium text-red-700 hover:bg-red-100 focus:outline-2 focus:outline-indigo-600"
          >
            Reintentar
          </button>
        </div>
      ) : null}

      {error ? (
        <p id={errorId} role="alert" className="text-sm text-red-600">
          {error}
        </p>
      ) : hint || atMax ? (
        <p id={hintId} className="text-sm text-gray-500">
          {atMax ? `Llegaste al máximo de ${max} comunas. Quitá una para elegir otra.` : hint}
        </p>
      ) : null}

      <p aria-live="polite" aria-atomic="true" className="sr-only">
        {announcement}
      </p>
    </div>
  )
}

export interface ComunaSelectProps extends Omit<ComunaPickerProps, 'value' | 'onChange' | 'single'> {
  /** Id de la comuna elegida ('' = ninguna). */
  value: string
  onChange: (id: string) => void
}

/** Variante de selección única (canchas): `value` es un id o ''. */
export function ComunaSelect({ value, onChange, ...rest }: ComunaSelectProps) {
  return (
    <ComunaPicker
      {...rest}
      single
      value={value === '' ? [] : [value]}
      onChange={(ids) => onChange(ids[ids.length - 1] ?? '')}
    />
  )
}
