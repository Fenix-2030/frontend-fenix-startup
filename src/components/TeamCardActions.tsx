import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'

export interface TeamCardActionsProps {
  /** Nombre del equipo: compone los nombres accesibles del kebab y del menú. */
  teamName: string
  /** Abre la confirmación de borrado (el padre es quien llama a la API). */
  onDelete: () => void
}

const ITEMS = ['ArrowDown', 'ArrowUp', 'Home', 'End'] as const

/**
 * Acciones del equipo en su tarjeta de "Mis equipos": menú kebab.
 *
 * Se renderiza solo si soy capitán (el jugador no ve ninguna acción) y queda FUERA del `<Link>`
 * de la tarjeta: un botón dentro de un enlace es marcado inválido y rompe el foco/Enter del
 * teclado. Mismo patrón WAI-ARIA "menu button" que `MemberActions`: al abrir el foco va al primer
 * menuitem, flechas ciclan, Escape/Tab cierran devolviendo el foco al kebab y al elegir un ítem
 * el foco vuelve al kebab ANTES de invocar la acción — así el modal que se abre lo registra como
 * elemento previo y lo restaura al cerrarse.
 */
export function TeamCardActions({ teamName, onDelete }: TeamCardActionsProps) {
  const [open, setOpen] = useState(false)
  const wrapperRef = useRef<HTMLDivElement>(null)
  const toggleRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) {
      return
    }
    function onDocPointerDown(event: MouseEvent | TouchEvent) {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', onDocPointerDown)
    document.addEventListener('touchstart', onDocPointerDown)
    return () => {
      document.removeEventListener('mousedown', onDocPointerDown)
      document.removeEventListener('touchstart', onDocPointerDown)
    }
  }, [open])

  // WAI-ARIA menu button: al abrir, el foco va al primer menuitem.
  useEffect(() => {
    if (open) {
      wrapperRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus()
    }
  }, [open])

  function closeAndReturnFocus() {
    setOpen(false)
    toggleRef.current?.focus()
  }

  function onMenuKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      event.preventDefault()
      closeAndReturnFocus()
      return
    }
    if (event.key === 'Tab') {
      // Tab cierra el menú y el kebab recupera el foco; el Tab sigue su curso natural.
      closeAndReturnFocus()
      return
    }
    if (!(ITEMS as readonly string[]).includes(event.key)) {
      return
    }
    event.preventDefault()
    const items = Array.from(
      wrapperRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not([disabled])') ??
        [],
    )
    if (items.length === 0) {
      return
    }
    const index = items.indexOf(document.activeElement as HTMLButtonElement)
    let next: HTMLButtonElement
    if (event.key === 'Home') {
      next = items[0]
    } else if (event.key === 'End') {
      next = items[items.length - 1]
    } else {
      const delta = event.key === 'ArrowDown' ? 1 : -1
      next =
        items[
          index === -1
            ? delta === 1
              ? 0
              : items.length - 1
            : (index + delta + items.length) % items.length
        ]
    }
    next.focus()
  }

  function remove() {
    setOpen(false)
    // El foco vuelve al kebab antes de abrir el confirm: si el equipo se elimina, el kebab
    // desaparece y el modal usa su destino de foco alternativo.
    toggleRef.current?.focus()
    onDelete()
  }

  return (
    <div ref={wrapperRef} className="pze-kebab-wrap">
      <button
        ref={toggleRef}
        type="button"
        className="pze-kebab"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Opciones de ${teamName}`}
        onClick={() => setOpen((value) => !value)}
      >
        <svg aria-hidden="true" viewBox="0 0 20 20" fill="currentColor" className="pze-kebab__icon">
          <circle cx="10" cy="4.5" r="1.75" />
          <circle cx="10" cy="10" r="1.75" />
          <circle cx="10" cy="15.5" r="1.75" />
        </svg>
      </button>
      {open ? (
        <div
          role="menu"
          tabIndex={-1}
          aria-label={`Acciones de ${teamName}`}
          onKeyDown={onMenuKeyDown}
          className="pze-menu"
        >
          <button type="button" role="menuitem" onClick={remove} className="pze-menu__item pze-menu__item--danger">
            Eliminar equipo
          </button>
        </div>
      ) : null}
    </div>
  )
}
