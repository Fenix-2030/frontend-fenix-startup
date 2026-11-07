import { useRef } from 'react'
import type { KeyboardEvent, ReactNode } from 'react'

export interface BandejaTabsProps<T extends string> {
  label: string
  items: readonly T[]
  selected: T
  onSelect: (item: T) => void
  tabId: (item: T) => string
  panelId: (item: T) => string
  renderTab: (item: T) => ReactNode
}

/**
 * Pestañas WAI-ARIA de la bandeja en Pizarra (SPEC SCRUM-78 §7): `role="tablist"` con foco
 * itinerante; ←/→ (circulares), Inicio y Fin mueven la selección y el foco. Mismo
 * comportamiento que `components/ui/Tabs`, con la piel de Pizarra (`.pzb-tabs`).
 */
export function BandejaTabs<T extends string>({
  label,
  items,
  selected,
  onSelect,
  tabId,
  panelId,
  renderTab,
}: BandejaTabsProps<T>) {
  const refs = useRef<Partial<Record<T, HTMLButtonElement | null>>>({})

  function select(next: T, focus: boolean): void {
    if (next !== selected) onSelect(next)
    if (focus) refs.current[next]?.focus()
  }

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>): void {
    const index = items.indexOf(selected)
    let next: T | null = null
    if (event.key === 'ArrowRight') next = items[(index + 1) % items.length]
    else if (event.key === 'ArrowLeft') next = items[(index - 1 + items.length) % items.length]
    else if (event.key === 'Home') next = items[0]
    else if (event.key === 'End') next = items[items.length - 1]
    if (next !== null) {
      event.preventDefault()
      select(next, true)
    }
  }

  return (
    <div role="tablist" aria-label={label} className="pzb-tabs">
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
            className="pzb-tab"
          >
            {renderTab(item)}
          </button>
        )
      })}
    </div>
  )
}
