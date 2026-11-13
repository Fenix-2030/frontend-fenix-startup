import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import pizarraTokens from '../../styles/pizarraTokens.css?raw'
import indexCss from '../../styles/index.css?raw'
import { cn } from '@/lib/utils'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from './dialog'

function Example() {
  return (
    <Dialog>
      <DialogTrigger>Proponer partido</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Proponer partido</DialogTitle>
          <DialogDescription>Elige rival, cancha y horario.</DialogDescription>
        </DialogHeader>
        <input aria-label="Rival" />
        <DialogFooter>
          <DialogClose>Volver</DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** Variables de shadcn/ui que el tema Pizarra debe definir (SCRUM-179 alcance 2). */
const SHADCN_VARS = [
  'background',
  'foreground',
  'card',
  'popover',
  'popover-foreground',
  'primary',
  'primary-foreground',
  'muted-foreground',
  'destructive',
  'border',
  'input',
  'ring',
  'radius',
]

describe('SCRUM-179 · ui/dialog (shadcn/ui + Base UI, tema Pizarra)', () => {
  it('AC-4: abre desde el disparador con role=dialog, aria-labelledby y aria-describedby', async () => {
    const user = userEvent.setup()
    render(<Example />)
    await user.click(screen.getByRole('button', { name: 'Proponer partido' }))

    const dialog = await screen.findByRole('dialog', { name: 'Proponer partido' })
    expect(dialog).toHaveAccessibleDescription('Elige rival, cancha y horario.')
    await waitFor(() => expect(dialog).toContainElement(document.activeElement as HTMLElement))
  })

  it('AC-4: Escape cierra y el foco vuelve al disparador', async () => {
    const user = userEvent.setup()
    render(<Example />)
    const trigger = screen.getByRole('button', { name: 'Proponer partido' })
    await user.click(trigger)
    await screen.findByRole('dialog')

    await user.keyboard('{Escape}')

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    await waitFor(() => expect(trigger).toHaveFocus())
  })

  it('AC-4: el ✕ tiene nombre accesible y cierra', async () => {
    const user = userEvent.setup()
    render(<Example />)
    await user.click(screen.getByRole('button', { name: 'Proponer partido' }))
    await screen.findByRole('dialog')

    await user.click(screen.getByRole('button', { name: 'Cerrar' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('AC-2: el portal lleva .pz-app y el popup usa solo utilidades del tema (sin paleta shadcn)', async () => {
    const user = userEvent.setup()
    render(<Example />)
    await user.click(screen.getByRole('button', { name: 'Proponer partido' }))
    const dialog = await screen.findByRole('dialog')

    expect(dialog.closest('.pz-app')).not.toBeNull()
    expect(dialog.className).toContain('bg-popover')
    expect(dialog.className).toContain('rounded-pz')
    expect(dialog.className).toContain('font-pz-body')
    // Nada de la paleta por defecto de shadcn (zinc/neutral/black/white) ni radios de Tailwind.
    expect(dialog.className).not.toMatch(/\b(bg|text|border)-(zinc|neutral|slate|black|white)\b/)
    expect(dialog.className).not.toMatch(/\brounded-(sm|md|lg|xl)\b/)
    expect(screen.getByRole('heading', { name: 'Proponer partido' }).className).toContain('font-pz-heading')
  })

  it('AC-5: la animación existe solo con motion-safe (prefers-reduced-motion = sin animación)', async () => {
    const user = userEvent.setup()
    render(<Example />)
    await user.click(screen.getByRole('button', { name: 'Proponer partido' }))
    const dialog = await screen.findByRole('dialog')

    for (const element of [dialog, document.querySelector('[data-slot="dialog-overlay"]') as HTMLElement]) {
      const classes = element.className.split(/\s+/)
      expect(classes.some((name) => name.startsWith('motion-safe:transition'))).toBe(true)
      expect(classes.filter((name) => /^(transition|duration|animate)/.test(name))).toEqual([])
    }
  })

  it('AC-2: cada variable shadcn del tema vale un token --pz-* dentro de .pz-app', () => {
    const block = pizarraTokens.slice(pizarraTokens.indexOf('SCRUM-179'))
    const scope = block.slice(block.indexOf('.pz-app {'), block.indexOf('}', block.indexOf('.pz-app {')))
    for (const name of SHADCN_VARS) {
      const match = scope.match(new RegExp(`--${name}:\\s*([^;]+);`))
      expect(match, `--${name}`).not.toBeNull()
      const value = (match as RegExpMatchArray)[1]
      // Solo tokens Pizarra (o el radio literal del sistema Pizarra, 12px).
      expect(value.includes('var(--pz-') || name === 'radius', `--${name}: ${value}`).toBe(true)
    }
    expect(scope).not.toMatch(/oklch|hsl\(/)
  })

  it('AC-2: foco visible sobre papel hueso (.pzl-paper, SCRUM-137) usa tinta', () => {
    expect(pizarraTokens).toMatch(/\.pz-app \.pzl-paper \{\s*--ring: var\(--pz-tinta\);/)
  })

  it('el puente @theme inline expone las utilidades del tema', () => {
    for (const name of ['background', 'popover', 'primary', 'ring', 'overlay']) {
      expect(indexCss).toContain(`--color-${name}: var(--${name});`)
    }
    expect(indexCss).toContain('--radius-pz: var(--radius);')
  })

  it('cn: resuelve conflictos de Tailwind y respeta la escala propia text-t1..t3', () => {
    expect(cn('p-5', false, 'p-6')).toBe('p-6')
    expect(cn('text-t3 text-popover-foreground')).toBe('text-t3 text-popover-foreground')
    expect(cn('text-t3', 'text-t2')).toBe('text-t2')
  })
})
