import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import comboboxSource from './combobox.tsx?raw'
import {
  Combobox,
  ComboboxChip,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxCollection,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxGroup,
  ComboboxInput,
  ComboboxItem,
  ComboboxLabel,
  ComboboxList,
  ComboboxSeparator,
  ComboboxValue,
} from './combobox'

/** SCRUM-136 · Combobox de shadcn/ui sobre Base UI con el tema Pizarra. */

const DEPORTES = ['Fútbol', 'Básquetbol', 'Vóleibol']

function Simple({ showClear = false, showTrigger = true }: { showClear?: boolean; showTrigger?: boolean }) {
  return (
    <div className="pz-app">
      <label htmlFor="deporte">Deporte</label>
      <Combobox items={DEPORTES}>
        <ComboboxInput id="deporte" showClear={showClear} showTrigger={showTrigger} placeholder="Busca" />
        <ComboboxContent>
          <ComboboxEmpty>Sin resultados</ComboboxEmpty>
          <ComboboxList>
            {(item: string) => (
              <ComboboxItem key={item} value={item}>
                {item}
              </ComboboxItem>
            )}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
    </div>
  )
}

function Grouped() {
  const groups = [
    { value: 'Equipo', items: ['Fútbol', 'Básquetbol'] },
    { value: 'Raqueta', items: ['Pádel'] },
  ]
  return (
    <Combobox items={groups} defaultOpen>
      <ComboboxInput aria-label="Deporte agrupado" showTrigger={false} />
      <ComboboxContent>
        <ComboboxList>
          {(group: (typeof groups)[number]) => (
            <ComboboxGroup key={group.value} items={group.items}>
              <ComboboxLabel>{group.value}</ComboboxLabel>
              <ComboboxCollection>
                {(item: string) => (
                  <ComboboxItem key={item} value={item}>
                    {item}
                  </ComboboxItem>
                )}
              </ComboboxCollection>
              <ComboboxSeparator />
            </ComboboxGroup>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  )
}

function Multiple({ showRemove = true }: { showRemove?: boolean }) {
  const [value, setValue] = useState<string[]>(['Fútbol'])
  return (
    <Combobox items={DEPORTES} multiple value={value} onValueChange={setValue}>
      <ComboboxChips>
        <ComboboxValue>
          {(selected: string[]) =>
            selected.map((item) => (
              <ComboboxChip key={item} removeLabel={`Quitar ${item}`} showRemove={showRemove}>
                {item}
              </ComboboxChip>
            ))
          }
        </ComboboxValue>
        <ComboboxChipsInput aria-label="Deportes" />
      </ComboboxChips>
      <ComboboxContent>
        <ComboboxList>
          {(item: string) => (
            <ComboboxItem key={item} value={item}>
              {item}
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  )
}

describe('ui/combobox (SCRUM-136)', () => {
  it('combobox + listbox de Base UI: flechas resaltan (aria-activedescendant), Enter elige y Escape cierra', async () => {
    const user = userEvent.setup()
    render(<Simple />)
    const input = screen.getByRole('combobox', { name: 'Deporte' })
    expect(input).toHaveAttribute('aria-expanded', 'false')

    input.focus()
    await user.keyboard('{ArrowDown}')
    expect(input).toHaveAttribute('aria-expanded', 'true')
    const listbox = screen.getByRole('listbox')
    expect(input).toHaveAttribute('aria-controls', listbox.id)
    const options = within(listbox).getAllByRole('option')
    expect(options.map((option) => option.textContent)).toEqual(DEPORTES)
    expect(input).toHaveAttribute('aria-activedescendant', options[0].id)

    await user.keyboard('{ArrowDown}{Enter}')
    expect(input).toHaveValue('Básquetbol')

    await user.keyboard('{ArrowDown}')
    expect(input).toHaveAttribute('aria-expanded', 'true')
    await user.keyboard('{Escape}')
    expect(input).toHaveAttribute('aria-expanded', 'false')
  })

  it('el portal lleva pz-app (las variables del tema existen en <body>) y el popup usa utilidades Pizarra', async () => {
    const user = userEvent.setup()
    render(<Simple />)
    await user.click(screen.getByRole('button', { name: 'Abrir lista', hidden: true }))
    await screen.findByRole('listbox')
    const popup = document.querySelector('[data-slot="combobox-content"]')
    expect(popup?.closest('.pz-app')).not.toBeNull()
    expect(popup).toHaveClass('bg-popover', 'text-popover-foreground', 'rounded-pz', 'border-border')
    expect(screen.getByRole('option', { name: 'Fútbol' })).toHaveClass('min-h-11', 'data-highlighted:bg-accent')
  })

  it('filtra con lo escrito y muestra el vacío; el ✕ limpia la selección', async () => {
    const user = userEvent.setup()
    render(<Simple showClear />)
    const input = screen.getByRole('combobox', { name: 'Deporte' })
    await user.type(input, 'zzz')
    expect(screen.getByText('Sin resultados')).toBeInTheDocument()
    await user.clear(input)
    await user.type(input, 'vól')
    await user.click(screen.getByRole('option', { name: 'Vóleibol' }))
    expect(input).toHaveValue('Vóleibol')
    await user.click(screen.getByRole('button', { name: 'Limpiar' }))
    expect(input).toHaveValue('')
  })

  it('sin botones: el input no reserva espacio; solo ✕: sin ▾; chip sin ✕ (showRemove=false)', () => {
    const { unmount } = render(<Simple showTrigger={false} />)
    expect(screen.getByRole('combobox', { name: 'Deporte' })).not.toHaveClass('pr-12')
    expect(screen.queryByRole('button', { name: 'Abrir lista', hidden: true })).not.toBeInTheDocument()
    unmount()
    const second = render(<Simple showTrigger={false} showClear />)
    expect(screen.getByRole('combobox', { name: 'Deporte' })).toHaveClass('pr-12')
    expect(screen.queryByRole('button', { name: 'Abrir lista', hidden: true })).not.toBeInTheDocument()
    second.unmount()
    render(<Multiple showRemove={false} />)
    expect(screen.queryByRole('button', { name: 'Quitar Fútbol' })).not.toBeInTheDocument()
    expect(screen.getByText('Fútbol', { selector: '[data-slot="combobox-chip"]' })).toBeInTheDocument()
  })

  it('grupos con etiqueta y separador', () => {
    render(<Grouped />)
    expect(screen.getAllByRole('group').length).toBeGreaterThanOrEqual(2)
    expect(screen.getByText('Raqueta')).toHaveAttribute('data-slot', 'combobox-label')
    expect(screen.getByRole('option', { name: 'Pádel' })).toBeInTheDocument()
    expect(document.querySelectorAll('[data-slot="combobox-separator"]')).toHaveLength(2)
  })

  it('múltiple con chips: el ✕ del chip (44 px) lo quita y elegir agrega otro', async () => {
    const user = userEvent.setup()
    render(<Multiple />)
    const remove = screen.getByRole('button', { name: 'Quitar Fútbol' })
    expect(remove).toHaveClass('h-11', 'w-11')
    await user.click(remove)
    expect(screen.queryByRole('button', { name: 'Quitar Fútbol' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('combobox', { name: 'Deportes' }))
    await user.click(screen.getByRole('option', { name: 'Vóleibol' }))
    expect(screen.getByText('Vóleibol', { selector: '[data-slot="combobox-chip"]' })).toBeInTheDocument()
  })

  it('vestido con Pizarra: sin Radix ni paleta/radios por defecto de shadcn; animación solo motion-safe', () => {
    expect(comboboxSource).not.toMatch(/@radix-ui/)
    expect(comboboxSource).not.toMatch(/lucide-react/)
    expect(comboboxSource).not.toMatch(/\b(bg-white|bg-black|text-neutral-|zinc-|rounded-lg|rounded-xl)/)
    expect(comboboxSource).not.toMatch(/['" ]transition-/)
    expect(comboboxSource).toMatch(/motion-safe:transition/)
    expect(comboboxSource).toMatch(/focus-visible:outline-ring/)
  })
})
