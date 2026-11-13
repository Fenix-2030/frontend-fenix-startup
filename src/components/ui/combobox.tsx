import { Combobox as ComboboxPrimitive } from '@base-ui/react/combobox'
import { forwardRef } from 'react'
import type { ComponentProps, ReactNode } from 'react'
import { cn } from '@/lib/utils'
import '../../styles/pizarraTokens.css'

/**
 * SCRUM-136 · Combobox de shadcn/ui sobre Base UI (no Radix), vestido con el tema Pizarra.
 *
 * Es código nuestro. El registro de shadcn (`ui.shadcn.com`) está bloqueado por la red, así que
 * `npx shadcn add combobox` no corre: se copió la estructura de la variante Base UI del repo de
 * shadcn (`apps/v4/registry/bases/base/ui/combobox.tsx`, commit e62c943) y se cambió:
 * - los estilos `cn-*` del registro por utilidades del tema (`bg-popover`, `outline-ring`,
 *   `rounded-pz`, `font-pz-body`…), cuyas variables existen solo dentro de `.pz-app`
 *   (styles/pizarraTokens.css): por eso el portal lleva `pz-app`, como `DialogPortal`;
 * - los íconos (`IconPlaceholder`/lucide) por `<svg>` en línea, sin dependencia nueva;
 * - `InputGroup`/`Button` del registro (no existen aquí) por `Combobox.InputGroup` de Base UI.
 *
 * Accesibilidad que da Base UI: input role="combobox" con aria-expanded/aria-controls y
 * aria-activedescendant hacia la opción resaltada, listbox con options y aria-selected,
 * flechas/Enter/Escape/Home/End, foco que se queda en el input. Animación solo `motion-safe:`.
 */

/** Las partes vestidas aceptan `className` como texto (se compone con `cn`). */
type Styled<T> = Omit<T, 'className'> & { className?: string }

const Combobox = ComboboxPrimitive.Root

function ComboboxValue(props: ComponentProps<typeof ComboboxPrimitive.Value>) {
  return <ComboboxPrimitive.Value data-slot="combobox-value" {...props} />
}

function ChevronIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" className="pointer-events-none h-4 w-4">
      <path d="m5 8 5 5 5-5" />
    </svg>
  )
}

function XIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.25" className="pointer-events-none h-4 w-4">
      <path d="m6 6 8 8M14 6l-8 8" />
    </svg>
  )
}

function CheckIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.5" className="pointer-events-none h-4 w-4">
      <path d="m4.5 10.5 3.5 3.5 7.5-8" />
    </svg>
  )
}

/** Botón de ícono 44 px con foco visible del tema. */
const iconButtonClass =
  'inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-pz text-muted-foreground ' +
  'hover:text-popover-foreground disabled:opacity-60 ' +
  'focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring'

function ComboboxTrigger({ className, children, ...props }: Styled<ComponentProps<typeof ComboboxPrimitive.Trigger>>) {
  return (
    <ComboboxPrimitive.Trigger data-slot="combobox-trigger" className={cn(iconButtonClass, className)} {...props}>
      {children}
      <ChevronIcon />
    </ComboboxPrimitive.Trigger>
  )
}

function ComboboxClear({ className, ...props }: Styled<ComponentProps<typeof ComboboxPrimitive.Clear>>) {
  return (
    <ComboboxPrimitive.Clear data-slot="combobox-clear" className={cn(iconButtonClass, className)} {...props}>
      <XIcon />
    </ComboboxPrimitive.Clear>
  )
}

/** Clase del input del tema: alto 48 px, borde `input`, fondo `card`, texto 16 px (sin zoom en iOS). */
const comboboxInputClass =
  'min-h-12 w-full min-w-0 rounded-pz border-[1.5px] border-input bg-card px-3 font-pz-body text-base font-medium ' +
  'text-card-foreground placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:opacity-60 ' +
  'aria-invalid:border-2 aria-invalid:border-primary ' +
  'focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring'

interface ComboboxInputProps extends Styled<ComponentProps<typeof ComboboxPrimitive.Input>> {
  /** Botón ▾ que abre la lista (default true, como shadcn). */
  showTrigger?: boolean
  /** Botón ✕ que limpia la selección (default false, como shadcn). */
  showClear?: boolean
  /** Clase del grupo que envuelve input y botones. */
  groupClassName?: string
  /** Sin las clases del tema: `className` define todo el aspecto (p. ej. `pzl-input` o el legado). */
  unstyled?: boolean
  /** Contenido antes del input dentro del grupo (p. ej. chips): mismo orden en el DOM y en pantalla. */
  startContent?: ReactNode
}

/** forwardRef: React 18 no pasa `ref` como prop (shadcn asume React 19). */
const ComboboxInput = forwardRef<HTMLInputElement, ComboboxInputProps>(function ComboboxInput(
  { className, groupClassName, children, disabled = false, showTrigger = true, showClear = false, unstyled = false, startContent, ...props },
  ref,
) {
  return (
    <ComboboxPrimitive.InputGroup data-slot="combobox-input-group" className={cn('relative flex items-center', groupClassName)}>
      {startContent}
      <ComboboxPrimitive.Input
        ref={ref}
        data-slot="combobox-input"
        disabled={disabled}
        className={cn(unstyled ? '' : comboboxInputClass, showTrigger || showClear ? 'pr-12' : '', className)}
        {...props}
      />
      {showTrigger || showClear ? (
        <div className="absolute inset-y-0 right-0 flex items-center">
          {showTrigger ? <ComboboxTrigger aria-label="Abrir lista" disabled={disabled} /> : null}
          {showClear ? <ComboboxClear aria-label="Limpiar" disabled={disabled} /> : null}
        </div>
      ) : null}
      {children}
    </ComboboxPrimitive.InputGroup>
  )
})

interface ComboboxContentProps extends Styled<ComponentProps<typeof ComboboxPrimitive.Popup>> {
  side?: ComponentProps<typeof ComboboxPrimitive.Positioner>['side']
  sideOffset?: ComponentProps<typeof ComboboxPrimitive.Positioner>['sideOffset']
  align?: ComponentProps<typeof ComboboxPrimitive.Positioner>['align']
  alignOffset?: ComponentProps<typeof ComboboxPrimitive.Positioner>['alignOffset']
  anchor?: ComponentProps<typeof ComboboxPrimitive.Positioner>['anchor']
  /** Dónde montar el portal (default `<body>`). Montarlo en el lugar conserva el scope de la pantalla. */
  container?: ComponentProps<typeof ComboboxPrimitive.Portal>['container']
  /** Mantiene el listbox en el DOM cerrado (aria-controls apunta siempre a un nodo real). */
  keepMounted?: boolean
  /** Clase del portal (default `pz-app`, para que existan las variables del tema). */
  portalClassName?: string
  /** Clase del positioner. */
  positionerClassName?: string
}

/** Portal + positioner + popup: la lista flotante, del ancho del input. */
function ComboboxContent({
  className,
  side = 'bottom',
  sideOffset = 6,
  align = 'start',
  alignOffset = 0,
  anchor,
  container,
  keepMounted,
  portalClassName = 'pz-app',
  positionerClassName,
  ...props
}: ComboboxContentProps) {
  return (
    <ComboboxPrimitive.Portal container={container} keepMounted={keepMounted} className={portalClassName}>
      <ComboboxPrimitive.Positioner
        side={side}
        sideOffset={sideOffset}
        align={align}
        alignOffset={alignOffset}
        anchor={anchor}
        className={cn('isolate z-50 outline-none', positionerClassName)}
      >
        <ComboboxPrimitive.Popup
          data-slot="combobox-content"
          className={cn(
            'relative max-h-(--available-height) w-(--anchor-width) max-w-(--available-width) origin-(--transform-origin)',
            'overflow-hidden rounded-pz border border-border bg-popover font-pz-body text-popover-foreground',
            'shadow-[0_12px_32px_var(--pz-sombra)]',
            'motion-safe:transition-[opacity,scale] motion-safe:duration-100',
            'data-ending-style:scale-[0.98] data-ending-style:opacity-0 data-starting-style:scale-[0.98] data-starting-style:opacity-0',
            className,
          )}
          {...props}
        />
      </ComboboxPrimitive.Positioner>
    </ComboboxPrimitive.Portal>
  )
}

function ComboboxList({ className, ...props }: Styled<ComponentProps<typeof ComboboxPrimitive.List>>) {
  return (
    <ComboboxPrimitive.List
      data-slot="combobox-list"
      className={cn('max-h-[min(15rem,var(--available-height))] overflow-y-auto overscroll-contain py-1 scroll-py-1 outline-none', className)}
      {...props}
    />
  )
}

interface ComboboxItemProps extends Styled<ComponentProps<typeof ComboboxPrimitive.Item>> {
  /** Marca de seleccionada (default: ✓ en SVG). */
  indicator?: ReactNode
  indicatorClassName?: string
}

function ComboboxItem({ className, children, indicator, indicatorClassName, ...props }: ComboboxItemProps) {
  return (
    <ComboboxPrimitive.Item
      data-slot="combobox-item"
      className={cn(
        'relative flex min-h-11 w-full cursor-pointer items-center justify-between gap-2 px-3 text-base outline-none select-none',
        'data-highlighted:bg-accent data-highlighted:text-accent-foreground',
        'data-selected:font-bold',
        'data-disabled:cursor-not-allowed data-disabled:opacity-60',
        className,
      )}
      {...props}
    >
      {children}
      <ComboboxPrimitive.ItemIndicator
        data-slot="combobox-item-indicator"
        className={cn('text-primary in-data-highlighted:text-accent-foreground', indicatorClassName)}
      >
        {indicator ?? <CheckIcon />}
      </ComboboxPrimitive.ItemIndicator>
    </ComboboxPrimitive.Item>
  )
}

function ComboboxGroup(props: ComponentProps<typeof ComboboxPrimitive.Group>) {
  return <ComboboxPrimitive.Group data-slot="combobox-group" {...props} />
}

function ComboboxLabel({ className, ...props }: Styled<ComponentProps<typeof ComboboxPrimitive.GroupLabel>>) {
  return (
    <ComboboxPrimitive.GroupLabel
      data-slot="combobox-label"
      className={cn('px-3 py-2 font-pz-heading text-sm font-bold text-muted-foreground', className)}
      {...props}
    />
  )
}

function ComboboxCollection(props: ComponentProps<typeof ComboboxPrimitive.Collection>) {
  return <ComboboxPrimitive.Collection data-slot="combobox-collection" {...props} />
}

function ComboboxEmpty({ className, ...props }: Styled<ComponentProps<typeof ComboboxPrimitive.Empty>>) {
  return (
    <ComboboxPrimitive.Empty
      data-slot="combobox-empty"
      className={cn('px-3 py-3 text-base text-muted-foreground empty:hidden', className)}
      {...props}
    />
  )
}

function ComboboxSeparator({ className, ...props }: Styled<ComponentProps<typeof ComboboxPrimitive.Separator>>) {
  return <ComboboxPrimitive.Separator data-slot="combobox-separator" className={cn('my-1 h-px bg-border', className)} {...props} />
}

function ComboboxChips({ className, ...props }: Styled<ComponentProps<typeof ComboboxPrimitive.Chips>>) {
  return <ComboboxPrimitive.Chips data-slot="combobox-chips" className={cn('flex flex-wrap items-center gap-1.5', className)} {...props} />
}

interface ComboboxChipProps extends Styled<ComponentProps<typeof ComboboxPrimitive.Chip>> {
  showRemove?: boolean
  /** Nombre accesible del ✕ del chip. */
  removeLabel?: string
}

function ComboboxChip({ className, children, showRemove = true, removeLabel = 'Quitar', ...props }: ComboboxChipProps) {
  return (
    <ComboboxPrimitive.Chip
      data-slot="combobox-chip"
      className={cn(
        'inline-flex max-w-full items-center rounded-full border border-border bg-card pl-3 text-sm font-semibold text-card-foreground',
        className,
      )}
      {...props}
    >
      {children}
      {showRemove ? (
        <ComboboxPrimitive.ChipRemove data-slot="combobox-chip-remove" aria-label={removeLabel} className={cn(iconButtonClass, 'rounded-full')}>
          <XIcon />
        </ComboboxPrimitive.ChipRemove>
      ) : null}
    </ComboboxPrimitive.Chip>
  )
}

function ComboboxChipsInput({ className, ...props }: Styled<ComponentProps<typeof ComboboxPrimitive.Input>>) {
  return (
    <ComboboxPrimitive.Input
      data-slot="combobox-chip-input"
      className={cn('min-h-11 min-w-16 flex-1 bg-transparent font-pz-body text-base text-card-foreground outline-none', className)}
      {...props}
    />
  )
}

export {
  CheckIcon as ComboboxCheckIcon,
  Combobox,
  ComboboxChip,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxClear,
  ComboboxCollection,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxGroup,
  ComboboxInput,
  ComboboxItem,
  ComboboxLabel,
  ComboboxList,
  ComboboxSeparator,
  ComboboxTrigger,
  ComboboxValue,
  XIcon as ComboboxXIcon,
}
