import { useEffect, useRef, useState } from 'react'

export interface MemberActionsProps {
  /** Nombre del miembro (para el aria-label del menú). */
  memberName: string
  /** El capitán NO puede cambiarse ni quitarse a sí mismo (deshabilitado + tooltip). */
  isSelf: boolean
  onPromote: () => void
  onRemove: () => void
}

const SELF_TOOLTIP = 'No podés cambiarte ni quitarte a vos mismo'

const itemClasses = (disabled: boolean) =>
  `block w-full px-3 py-1.5 text-left text-sm disabled:cursor-not-allowed disabled:opacity-50 ${
    disabled ? 'text-gray-400' : 'text-gray-700 hover:bg-gray-100'
  }`

/** Acciones del capitán por miembro: botones inline en desktop, menú kebab en mobile. */
export function MemberActions({ memberName, isSelf, onPromote, onRemove }: MemberActionsProps) {
  const [open, setOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)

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

  function promote() {
    setOpen(false)
    onPromote()
  }

  function remove() {
    setOpen(false)
    onRemove()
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
            className="h-9 rounded-md border border-gray-300 bg-white px-3 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Hacer capitán
          </button>
        </span>
        <span title={isSelf ? SELF_TOOLTIP : undefined}>
          <button
            type="button"
            disabled={isSelf}
            onClick={remove}
            className="h-9 rounded-md border border-red-200 bg-white px-3 text-sm font-medium text-red-600 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Quitar
          </button>
        </span>
      </div>
      {/* Mobile: menú kebab */}
      <div className="sm:hidden">
        <button
          type="button"
          aria-haspopup="menu"
          aria-expanded={open}
          aria-label={`Opciones de ${memberName}`}
          onClick={() => setOpen(!open)}
          className="flex h-9 w-9 items-center justify-center rounded-md border border-gray-300 bg-white text-gray-600 hover:bg-gray-50"
        >
          <span aria-hidden="true">⋮</span>
        </button>
        {open ? (
          <div
            role="menu"
            className="absolute right-0 z-10 mt-1 w-44 rounded-md border border-gray-200 bg-white py-1 shadow-md"
          >
            <button
              type="button"
              role="menuitem"
              disabled={isSelf}
              title={isSelf ? SELF_TOOLTIP : undefined}
              onClick={promote}
              className={itemClasses(isSelf)}
            >
              Hacer capitán
            </button>
            <button
              type="button"
              role="menuitem"
              disabled={isSelf}
              title={isSelf ? SELF_TOOLTIP : undefined}
              onClick={remove}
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
