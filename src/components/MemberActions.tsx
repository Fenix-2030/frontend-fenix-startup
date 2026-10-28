import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { buttonClass } from './ui/styles'

export interface MemberActionsProps {
  /** Nombre del miembro (para el aria-label del menú). */
  memberName: string
  /** El capitán NO puede cambiarse ni quitarse a sí mismo (deshabilitado + tooltip). */
  isSelf: boolean
  onPromote: () => void
  onRemove: () => void
}

const SELF_TOOLTIP = 'No puedes cambiarte ni quitarte a ti mismo'

const itemClasses = (disabled: boolean) =>
  `flex min-h-11 w-full items-center px-4 text-left text-base font-semibold disabled:cursor-not-allowed disabled:opacity-60 ${
    disabled ? 'text-tiza' : 'text-asfalto hover:bg-losa'
  }`

/** Acciones del capitán por miembro: botones inline en desktop, menú kebab en mobile. */
export function MemberActions({ memberName, isSelf, onPromote, onRemove }: MemberActionsProps) {
  const [open, setOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  const toggleRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) {
      return
    }
    function onDocClick(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', onDocClick)
    return () => document.removeEventListener('mousedown', onDocClick)
  }, [open])

  function getItems(): HTMLButtonElement[] {
    return Array.from(
      menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not([disabled])') ??
        [],
    )
  }

  // Patrón WAI-ARIA "menu button": al abrir, el foco va al primer menuitem.
  useEffect(() => {
    if (open) {
      const first = getItems()[0]
      if (first) {
        first.focus()
      } else {
        menuRef.current?.querySelector<HTMLElement>('[role="menu"]')?.focus()
      }
    }
  }, [open])

  // S5: soporte de teclado del menú — Escape cierra y devuelve el foco al
  // kebab; flechas ciclan entre los menuitems habilitados.
  function onMenuKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      event.preventDefault()
      setOpen(false)
      toggleRef.current?.focus()
      return
    }
    if (event.key === 'Tab') {
      // Tab cierra el menú; el foco vuelve al kebab y Tab sigue su curso natural.
      setOpen(false)
      toggleRef.current?.focus()
      return
    }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
      return
    }
    event.preventDefault()
    const items = getItems()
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

  function promote() {
    setOpen(false)
    onPromote()
  }

  function remove() {
    setOpen(false)
    onRemove()
  }

  // D2 (SCRUM-44): al activar un menuitem el menú se desmonta junto con el
  // item enfocado. Patrón WAI-ARIA "menu button": el foco vuelve al kebab
  // ANTES de invocar la acción, así el modal que se abre lo registra como
  // elemento previo y lo restaura al cerrarse (Cancelar/Escape/error).
  function selectFromMenu(action: () => void) {
    toggleRef.current?.focus()
    action()
  }

  return (
    <div ref={menuRef} className="relative">
      {/* Desktop: botones inline */}
      <div className="hidden items-center gap-2 sm:flex">
        <span title={isSelf ? SELF_TOOLTIP : undefined}>
          <button
            type="button"
            disabled={isSelf}
            onClick={promote}
            className={buttonClass('quiet', { size: 'sm' })}
          >
            Hacer capitán
          </button>
        </span>
        <span title={isSelf ? SELF_TOOLTIP : undefined}>
          <button
            type="button"
            disabled={isSelf}
            onClick={remove}
            className={buttonClass('danger', { size: 'sm' })}
          >
            Quitar
          </button>
        </span>
      </div>
      {/* Mobile: menú kebab */}
      <div className="sm:hidden">
        <button
          ref={toggleRef}
          type="button"
          aria-haspopup="menu"
          aria-expanded={open}
          aria-label={`Opciones de ${memberName}`}
          onClick={() => setOpen(!open)}
          className="flex h-11 w-11 items-center justify-center rounded-cancha border-2 border-borde bg-superficie text-asfalto hover:border-tiza"
        >
          <svg aria-hidden="true" viewBox="0 0 20 20" fill="currentColor" className="h-5 w-5">
            <circle cx="10" cy="4.5" r="1.75" />
            <circle cx="10" cy="10" r="1.75" />
            <circle cx="10" cy="15.5" r="1.75" />
          </svg>
        </button>
        {open ? (
          <div
            role="menu"
            tabIndex={-1}
            onKeyDown={onMenuKeyDown}
            className="absolute right-0 z-10 mt-1 w-48 overflow-hidden rounded-cancha border border-tiza bg-superficie py-1 shadow-pintada focus:outline-none"
          >
            <button
              type="button"
              role="menuitem"
              disabled={isSelf}
              title={isSelf ? SELF_TOOLTIP : undefined}
              onClick={() => selectFromMenu(promote)}
              className={itemClasses(isSelf)}
            >
              Hacer capitán
            </button>
            <button
              type="button"
              role="menuitem"
              disabled={isSelf}
              title={isSelf ? SELF_TOOLTIP : undefined}
              onClick={() => selectFromMenu(remove)}
              className={itemClasses(isSelf)}
            >
              Quitar
            </button>
          </div>
        ) : null}
      </div>
    </div>
  )
}
