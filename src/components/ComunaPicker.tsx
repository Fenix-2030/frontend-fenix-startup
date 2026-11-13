import { useMemo, useRef, useState, useId } from 'react'
import type { KeyboardEvent } from 'react'
import { Combobox as ComboboxPrimitive } from '@base-ui/react/combobox'
import { useComunas } from '../hooks/useComunas'
import { COMUNAS_MAX, normalizeComunaText } from '../services/comunas'
import type { Comuna } from '../services/comunas'
import { Combobox, ComboboxContent, ComboboxInput, ComboboxItem, ComboboxList, ComboboxXIcon } from './ui/combobox'
import { FIELD_ERROR_CLASS, HINT_CLASS, INPUT_CLASS, LABEL_CLASS, buttonClass } from './ui/styles'
import '../styles/pizarraForm.css'

export type ComunaPickerVariant = 'default' | 'pizarra'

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
  /**
   * SCRUM-136 · Estilo. `default` (sin la prop): Multicancha, igual que antes (TeamForm,
   * VenueForm). `pizarra`: tema Pizarra sobre carbón, para pantallas `.pz-app` (sin `.pzl-paper`).
   */
  variant?: ComunaPickerVariant
}

/** Valor (id) y etiqueta de una comuna: los usan el Combobox de Base UI y los chips. */
const comunaValue = (comuna: Comuna): string => comuna.id
const comunaLabel = (comuna: Comuna): string => comuna.nombre

export const MAX_COMUNAS_MESSAGE = `Máximo ${COMUNAS_MAX} comunas`
export const COMUNAS_LOAD_ERROR = 'No pudimos cargar las comunas'

/** Clases por variante. `default` conserva las del sistema anterior; `pizarra` usa el tema. */
const VARIANT_CLASSES = {
  default: {
    label: LABEL_CLASS,
    counter: 'shrink-0 text-sm font-semibold text-tiza',
    chip: 'inline-flex max-w-full items-center rounded-full bg-losa pl-3 text-sm font-semibold text-asfalto',
    chipRemove:
      'inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-tiza hover:text-cono-texto disabled:opacity-60',
    input: INPUT_CLASS,
    popup: 'rounded-cancha border border-tiza bg-superficie font-sans text-asfalto shadow-pintada',
    item: 'text-asfalto data-highlighted:bg-losa data-highlighted:text-asfalto data-selected:text-cancha aria-disabled:cursor-not-allowed aria-disabled:text-tiza',
    indicator: 'font-extrabold text-cancha in-data-highlighted:text-cancha',
    hint: HINT_CLASS,
    error: FIELD_ERROR_CLASS,
    loadError:
      'flex flex-wrap items-center justify-between gap-2 rounded-cancha border-l-4 border-cono bg-superficie px-3 py-2 text-sm font-semibold text-cono-texto shadow-pintada',
    retry: buttonClass('danger', { size: 'sm' }),
  },
  pizarra: {
    label: 'pzc-label',
    counter: 'shrink-0 font-pz-body text-sm font-semibold text-muted-foreground',
    chip: 'inline-flex max-w-full items-center rounded-full border border-border bg-card pl-3 font-pz-body text-sm font-semibold text-card-foreground',
    chipRemove:
      'inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:text-primary disabled:opacity-60 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring',
    input: 'pzl-input w-full min-w-0 placeholder:text-muted-foreground',
    popup: '',
    item: 'aria-disabled:cursor-not-allowed aria-disabled:text-muted-foreground aria-disabled:opacity-60',
    indicator: '',
    hint: 'pzc-muted',
    error: 'pzl-error',
    loadError:
      'flex flex-wrap items-center justify-between gap-2 rounded-pz border border-border bg-card px-3 py-2 font-pz-body text-sm font-semibold text-card-foreground',
    retry:
      'inline-flex min-h-11 items-center justify-center rounded-pz bg-primary px-4 font-pz-heading text-sm font-extrabold text-primary-foreground focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring',
  },
} as const

/**
 * Selector de comunas (SCRUM-48; SCRUM-136 sobre el Combobox de Base UI, `ui/combobox.tsx`).
 * Base UI da el patrón WAI-ARIA (combobox + listbox con aria-activedescendant, flechas, Enter,
 * Escape, foco en el input). Aquí queda la lógica de siempre: filtra sin distinguir tildes ni
 * mayúsculas, muestra las elegidas como chips con botón de quitar y, en modo múltiple, limita a 5
 * (opciones marcadas aria-disabled + anuncio aria-live).
 *
 * Teclado: ↓/↑ abren y recorren · Enter elige/quita la opción resaltada · Escape cierra la lista
 * (o limpia la búsqueda) sin cerrar un Modal padre · Backspace con la búsqueda vacía quita la
 * última comuna.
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
  variant = 'default',
}: ComunaPickerProps) {
  const { state, retry } = useComunas()
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [announcement, setAnnouncement] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  const portalRef = useRef<HTMLDivElement>(null)
  const counterId = useId()
  const hintId = useId()
  const errorId = useId()
  const classes = VARIANT_CLASSES[variant]

  const catalog = useMemo(() => (state.status === 'ready' ? state.comunas : []), [state])
  const names = useMemo(() => {
    const map = new Map<string, string>()
    for (const comuna of [...(knownComunas ?? []), ...catalog]) {
      map.set(comunaValue(comuna), comunaLabel(comuna))
    }
    return map
  }, [catalog, knownComunas])

  const items = useMemo(
    () =>
      ComboboxPrimitive.createItems(catalog, {
        getValue: comunaValue,
        getLabel: comunaLabel,
      }),
    [catalog],
  )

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

  function nameOf(comunaId: string): string {
    return names.get(comunaId) ?? comunaId
  }

  /** aria-live no relee un texto idéntico: se alterna un espacio duro para forzar el anuncio. */
  function announce(message: string): void {
    setAnnouncement((current) => (current === message ? `${message}\u00a0` : message))
  }

  function remove(comunaId: string): void {
    onChange(value.filter((item) => item !== comunaId))
    announce(`${nameOf(comunaId)} quitada`)
  }

  /** Base UI propone la selección nueva; la lógica de límite y anuncios es nuestra. */
  function onValueChange(next: string[]): void {
    const added = next.find((item) => !value.includes(item))
    const removed = value.find((item) => !next.includes(item))
    if (single) {
      // Elegir de nuevo la comuna actual (Base UI la "desmarca") la mantiene, como antes.
      const chosen = added ?? value[0]
      if (chosen) {
        onChange([chosen])
        announce(`${nameOf(chosen)} seleccionada`)
      }
      setQuery('')
      setOpen(false)
      return
    }
    if (added) {
      if (atMax) {
        // La opción está deshabilitada: no se agrega, pero la búsqueda se limpia igual.
        announce(MAX_COMUNAS_MESSAGE)
      } else {
        const result = [...value, added]
        onChange(result)
        announce(result.length >= max ? `${nameOf(added)} agregada. ${MAX_COMUNAS_MESSAGE}` : `${nameOf(added)} agregada`)
      }
    } else if (removed) {
      remove(removed)
    }
    // Multi: la lista sigue abierta y la búsqueda se limpia.
    setQuery('')
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>): void {
    switch (event.key) {
      case 'Enter': {
        // Con texto en la búsqueda (haya o no coincidencias) o con la lista abierta, Enter NUNCA
        // envía el formulario: solo con la búsqueda vacía y la lista cerrada.
        if (listOpen || query.trim() !== '') {
          event.preventDefault()
        }
        return
      }
      case 'Escape': {
        // Con la lista visible Base UI la cierra (y no deja subir el Escape); si no, se limpia la
        // búsqueda. stopPropagation: un Modal padre no debe cerrarse con este Escape.
        if (listOpen) {
          event.stopPropagation()
          setOpen(false)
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
    <div className={variant === 'pizarra' ? 'pzl-field' : 'space-y-1.5'} data-variant={variant}>
      <div className="flex items-baseline justify-between gap-2">
        <label htmlFor={id} className={classes.label}>
          {label}
        </label>
        {single ? null : (
          <span id={counterId} className={classes.counter}>
            <span aria-hidden="true">
              {value.length}/{max}
            </span>
            <span className="sr-only">
              {value.length} de {max} comunas elegidas
            </span>
          </span>
        )}
      </div>

      <Combobox
        multiple
        items={items}
        filteredItems={filtered}
        value={value}
        onValueChange={(next, details) => {
          // Base UI vacía la selección con Escape (lista cerrada) y frena el evento. Aquí no: Escape
          // solo limpia la búsqueda y, con el picker en reposo, sube al Modal padre (lo cierra).
          if (details.reason === 'escape-key') {
            details.cancel()
            details.allowPropagation()
            return
          }
          onValueChange(next)
        }}
        inputValue={query}
        onInputValueChange={(next, details) => {
          // Solo lo que escribe el usuario cambia la búsqueda. Base UI también la vacía al cerrar la
          // lista ('input-clear'); aquí se conserva, como antes, y la selección la limpia `onValueChange`.
          if (details.reason === 'input-change') {
            setQuery(next)
            setOpen(true)
          }
        }}
        open={listOpen}
        onOpenChange={(next, details) => {
          if (next) {
            setOpen(true)
          } else if (!(details.reason === 'item-press' && !single)) {
            // Multi: elegir no cierra la lista (se pueden elegir varias seguidas).
            setOpen(false)
          }
        }}
        autoHighlight
        // `disabled` va solo en el input: el de Root llega al DOM un render tarde y los forms que
        // re-habilitan y enfocan `#id` en el mismo efecto (tras un 400) no lograrían el foco.
      >
        <ComboboxInput
          ref={inputRef}
          id={inputId}
          showTrigger={false}
          aria-label={loadFailed ? label : undefined}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy || undefined}
          autoComplete="off"
          disabled={inputDisabled}
          placeholder={state.status === 'loading' ? 'Cargando comunas…' : single ? 'Busca la comuna' : 'Busca tu comuna'}
          onKeyDown={onKeyDown}
          unstyled
          className={classes.input}
          groupClassName="flex-col items-stretch gap-1.5"
          // Chips dentro del grupo del input (patrón de Base UI) y antes del input en el DOM: siguen
          // visibles para el lector de pantalla con la lista abierta y el orden de Tab es el visual.
          startContent={
            value.length > 0 ? (
              <ul aria-label={single ? 'Comuna elegida' : 'Comunas elegidas'} className="flex flex-wrap gap-1.5">
                {value.map((comunaId) => (
                  <li key={comunaId}>
                    <span className={classes.chip}>
                      <span className="break-words">{nameOf(comunaId)}</span>
                      <button
                        type="button"
                        aria-label={`Quitar ${nameOf(comunaId)}`}
                        disabled={disabled}
                        onClick={() => {
                          remove(comunaId)
                          inputRef.current?.focus()
                        }}
                        className={classes.chipRemove}
                      >
                        <ComboboxXIcon />
                      </button>
                    </span>
                  </li>
                ))}
              </ul>
            ) : null
          }
        />
        {/* Portal en el lugar: conserva el scope de la pantalla (`.pz-app`, Modal) y el listbox existe
            siempre (aria-controls apunta a un nodo real). */}
        <div ref={portalRef} className="relative" />
        <ComboboxContent container={portalRef} keepMounted portalClassName="" className={classes.popup}>
          <ComboboxList
            aria-label={`Opciones: ${label}`}
            aria-multiselectable={single ? undefined : true}
          >
            {(comuna: Comuna) => {
              const selected = value.includes(comuna.id)
              const optionDisabled = atMax && !selected
              return (
                <ComboboxItem
                  key={comuna.id}
                  value={comuna.id}
                  aria-disabled={optionDisabled ? true : undefined}
                  className={classes.item}
                  indicatorClassName={classes.indicator}
                  indicator={variant === 'default' ? <span aria-hidden="true">✓</span> : undefined}
                >
                  <span>{comuna.nombre}</span>
                </ComboboxItem>
              )
            }}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>

      {open && ready && filtered.length === 0 ? <p className={classes.hint}>No encontramos comunas con ese nombre</p> : null}

      {state.status === 'loading' ? (
        <p role="status" className={classes.hint}>
          Cargando comunas…
        </p>
      ) : null}

      {state.status === 'error' ? (
        <div role="alert" className={classes.loadError}>
          <span>{COMUNAS_LOAD_ERROR}</span>
          <button
            type="button"
            id={id}
            // aria-label explícito: el <label for={id}> no debe renombrar el botón.
            aria-label="Reintentar"
            onClick={retry}
            className={classes.retry}
          >
            Reintentar
          </button>
        </div>
      ) : null}

      {error ? (
        <p id={errorId} role="alert" className={classes.error}>
          {error}
        </p>
      ) : hint || atMax ? (
        <p id={hintId} className={classes.hint}>
          {atMax ? `Llegaste al máximo de ${max} comunas. Quita una para elegir otra.` : hint}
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
