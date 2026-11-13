import { Dialog as DialogPrimitive } from '@base-ui/react/dialog'
import type { ComponentProps, ReactNode } from 'react'
import { cn } from '@/lib/utils'
import '../../styles/pizarraTokens.css'

/**
 * SCRUM-179 · Dialog de shadcn/ui sobre Base UI (no Radix), vestido con el tema Pizarra.
 *
 * Es código nuestro: se trajo con la estructura de shadcn (`npx shadcn add dialog`, estilo
 * `base-nova`) y se reemplazó todo estilo por defecto por utilidades del tema Pizarra
 * (`bg-popover`, `ring-ring`, `rounded-pz`, `font-pz-heading`…), cuyas variables existen solo
 * dentro de `.pz-app` (styles/pizarraTokens.css). Por eso el portal lleva `pz-app`.
 *
 * Accesibilidad que da Base UI: role="dialog" + aria-modal, aria-labelledby/aria-describedby
 * desde DialogTitle/DialogDescription, foco inicial dentro, Tab atrapado, Escape cierra y el
 * foco vuelve al disparador. Animación solo con `motion-safe:` (AC-5: sin animación con
 * prefers-reduced-motion).
 */

/** Las partes vestidas aceptan `className` como texto (se compone con `cn`). */
type Styled<T> = Omit<T, 'className'> & { className?: string }

function Dialog(props: ComponentProps<typeof DialogPrimitive.Root>) {
  return <DialogPrimitive.Root data-slot="dialog" {...props} />
}

function DialogTrigger(props: ComponentProps<typeof DialogPrimitive.Trigger>) {
  return <DialogPrimitive.Trigger data-slot="dialog-trigger" {...props} />
}

function DialogPortal({ className, ...props }: Styled<ComponentProps<typeof DialogPrimitive.Portal>>) {
  return <DialogPrimitive.Portal data-slot="dialog-portal" className={cn('pz-app', className)} {...props} />
}

function DialogClose(props: ComponentProps<typeof DialogPrimitive.Close>) {
  return <DialogPrimitive.Close data-slot="dialog-close" {...props} />
}

function DialogOverlay({ className, ...props }: Styled<ComponentProps<typeof DialogPrimitive.Backdrop>>) {
  return (
    <DialogPrimitive.Backdrop
      data-slot="dialog-overlay"
      className={cn(
        'fixed inset-0 z-50 bg-overlay',
        'motion-safe:transition-opacity motion-safe:duration-150 data-ending-style:opacity-0 data-starting-style:opacity-0',
        className,
      )}
      {...props}
    />
  )
}

function DialogViewport({ className, ...props }: Styled<ComponentProps<typeof DialogPrimitive.Viewport>>) {
  return (
    <DialogPrimitive.Viewport
      data-slot="dialog-viewport"
      className={cn('fixed inset-0 z-50 flex items-center justify-center p-4', className)}
      {...props}
    />
  )
}

function DialogPopup({ className, ...props }: Styled<ComponentProps<typeof DialogPrimitive.Popup>>) {
  return (
    <DialogPrimitive.Popup
      data-slot="dialog-popup"
      className={cn(
        'relative max-h-[calc(100dvh-2rem)] w-full max-w-md overflow-y-auto rounded-pz border border-border',
        'bg-popover p-5 font-pz-body text-base text-popover-foreground shadow-[0_16px_40px_var(--pz-sombra)] outline-none sm:p-6',
        'motion-safe:transition-[opacity,scale] motion-safe:duration-150 motion-safe:ease-out',
        'data-ending-style:scale-[0.98] data-ending-style:opacity-0 data-starting-style:scale-[0.98] data-starting-style:opacity-0',
        className,
      )}
      {...props}
    />
  )
}

function CloseIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" className="h-5 w-5">
      <path d="m5 5 10 10M15 5 5 15" />
    </svg>
  )
}

/** Clases del botón ✕: objetivo táctil 44 px y foco visible con el anillo del tema. */
const closeButtonClass =
  'absolute top-3 right-3 flex h-11 w-11 items-center justify-center rounded-pz text-muted-foreground ' +
  'hover:bg-muted hover:text-popover-foreground disabled:opacity-60 ' +
  'focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring'

interface DialogContentProps extends Styled<ComponentProps<typeof DialogPrimitive.Popup>> {
  /** Muestra el botón ✕ (default true). Base UI recomienda un Close dentro del popup modal. */
  showCloseButton?: boolean
  /** Nombre accesible del ✕ (default "Cerrar"). */
  closeLabel?: string
  /** Dónde montar el portal (default `<body>`). */
  container?: ComponentProps<typeof DialogPrimitive.Portal>['container']
  children?: ReactNode
}

/** Composición habitual: portal + overlay + viewport + popup con ✕. */
function DialogContent({
  className,
  children,
  showCloseButton = true,
  closeLabel = 'Cerrar',
  container,
  ...props
}: DialogContentProps) {
  return (
    <DialogPortal container={container}>
      <DialogOverlay />
      <DialogViewport>
        <DialogPopup className={className} {...props}>
          {children}
          {showCloseButton ? (
            <DialogClose aria-label={closeLabel} className={closeButtonClass}>
              <CloseIcon />
            </DialogClose>
          ) : null}
        </DialogPopup>
      </DialogViewport>
    </DialogPortal>
  )
}

function DialogHeader({ className, ...props }: ComponentProps<'div'>) {
  return <div data-slot="dialog-header" className={cn('mb-4 flex flex-col gap-2 pr-10', className)} {...props} />
}

function DialogFooter({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      data-slot="dialog-footer"
      className={cn('mt-5 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end', className)}
      {...props}
    />
  )
}

function DialogTitle({ className, ...props }: Styled<ComponentProps<typeof DialogPrimitive.Title>>) {
  return (
    <DialogPrimitive.Title
      data-slot="dialog-title"
      className={cn('font-pz-heading text-t3 font-extrabold text-popover-foreground', className)}
      {...props}
    />
  )
}

function DialogDescription({ className, ...props }: Styled<ComponentProps<typeof DialogPrimitive.Description>>) {
  return (
    <DialogPrimitive.Description
      data-slot="dialog-description"
      className={cn('text-base text-muted-foreground', className)}
      {...props}
    />
  )
}

export {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogOverlay,
  DialogPopup,
  DialogPortal,
  DialogTitle,
  DialogTrigger,
  DialogViewport,
}
