import { useRef } from 'react'
import type { KeyboardEvent, ReactNode } from 'react'

export interface TabsProps<T extends string> {
  /** aria-label del tablist. */
  label: string
  items: readonly T[]
  selected: T
  onSelect: (item: T) => void
  tabId: (item: T) => string
  panelId: (item: T) => string
  renderTab: (item: T) => ReactNode
  /**
   * Piel alternativa (p. ej. Pizarra en la bandeja, SCRUM-125): si se pasan, reemplazan
   * las clases por defecto del tablist y de cada pestaña. El comportamiento no cambia.
   */
  className?: string
  tabClassName?: string
}

/**
 * Pestañas WAI-ARIA (tablist/tab con roving tabindex; ←/→/Inicio/Fin mueven
 * la selección y el foco). Estilo de línea de cancha: la pestaña activa se
 * marca con una franja pintada de 3px.
 */
export function Tabs<T extends string>({
  label,
  items,
  selected,
  onSelect,
  tabId,
  panelId,
  renderTab,
  className,
  tabClassName,
}: TabsProps<T>) {
  const refs = useRef<Partial<Record<T, HTMLButtonElement | null>>>({})

  function select(next: T, focus: boolean): void {
    if (next !== selected) {
      onSelect(next)
    }
    if (focus) {
      refs.current[next]?.focus()
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>): void {
    const index = items.indexOf(selected)
    let next: T | null = null
    if (event.key === 'ArrowRight') {
      next = items[(index + 1) % items.length]
    } else if (event.key === 'ArrowLeft') {
      next = items[(index - 1 + items.length) % items.length]
    } else if (event.key === 'Home') {
      next = items[0]
    } else if (event.key === 'End') {
      next = items[items.length - 1]
    }
    if (next !== null) {
      event.preventDefault()
      select(next, true)
    }
  }

  return (
    <div role="tablist" aria-label={label} className={className ?? 'flex border-b-2 border-borde'}>
      {items.map((item) => {
        const isSelected = item === selected
        return (
          <button
            key={item}
            ref={(node) => {
              refs.current[item] = node
            }}
            id={tabId(item)}
            type="button"
            role="tab"
            aria-selected={isSelected}
            aria-controls={panelId(item)}
            tabIndex={isSelected ? 0 : -1}
            onClick={() => select(item, false)}
            onKeyDown={onKeyDown}
            className={
              tabClassName ??
              `-mb-0.5 inline-flex min-h-12 flex-1 items-center justify-center gap-1.5 border-b-3 px-2 text-base sm:flex-none sm:px-5 ${
                isSelected
                  ? 'border-cancha font-bold text-asfalto'
                  : 'border-transparent font-semibold text-tiza hover:border-tiza hover:text-asfalto'
              }`
            }
          >
            {renderTab(item)}
          </button>
        )
      })}
    </div>
  )
}
