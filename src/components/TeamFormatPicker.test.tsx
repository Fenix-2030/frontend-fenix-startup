import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import type { FootballFormat } from '../constants/formats'
import { TEAM_FORMAT_HINT, TEAM_FORMAT_LABEL, TeamFormatPicker } from './TeamFormatPicker'
import type { TeamFormatPickerProps } from './TeamFormatPicker'

function Harness({
  initial = null,
  onChange,
  ...props
}: Partial<TeamFormatPickerProps> & { initial?: FootballFormat | null }) {
  const [value, setValue] = useState<FootballFormat | null>(initial)
  return (
    <TeamFormatPicker
      {...props}
      value={value}
      onChange={(format) => {
        setValue(format)
        onChange?.(format)
      }}
    />
  )
}

const group = () => screen.getByRole('radiogroup', { name: TEAM_FORMAT_LABEL })
const radios = () => within(group()).getAllByRole('radio') as HTMLInputElement[]

describe('TeamFormatPicker (SCRUM-221, "¿Qué juegan?")', () => {
  it('radiogroup con nombre, ayuda como descripción y tres radios nativos del mismo grupo', () => {
    render(<Harness initial="f7" />)

    expect(group().tagName).toBe('FIELDSET')
    expect(group()).toHaveAccessibleDescription(TEAM_FORMAT_HINT)
    expect(radios().map((radio) => radio.value)).toEqual(['f5', 'f7', 'f11'])
    expect(new Set(radios().map((radio) => radio.name))).toEqual(new Set(['format']))
    expect(radios().map((radio) => radio.checked)).toEqual([false, true, false])
    expect(within(group()).getByRole('radio', { name: 'F5 5 por lado' })).toBe(radios()[0])
    expect(within(group()).getByRole('radio', { name: 'F11 11 por lado' })).toBe(radios()[2])
  })

  it('cada radio va dentro de su label: la tarjeta entera lo elige', async () => {
    const onChange = vi.fn()
    const user = userEvent.setup()
    render(<Harness initial="f7" onChange={onChange} />)

    for (const radio of radios()) expect(radio.closest('label')).not.toBeNull()
    await user.click(screen.getByText('5 por lado'))

    expect(onChange).toHaveBeenCalledWith('f5')
    expect(radios().map((radio) => radio.checked)).toEqual([true, false, false])
  })

  it('teclado: Tab entra al grupo en la elegida y las flechas mueven la selección', async () => {
    const onChange = vi.fn()
    const user = userEvent.setup()
    render(
      <>
        <button type="button">antes</button>
        <Harness initial="f7" onChange={onChange} />
      </>,
    )

    screen.getByRole('button', { name: 'antes' }).focus()
    await user.tab()
    expect(radios()[1]).toHaveFocus()
    await user.keyboard('{ArrowRight}')
    expect(onChange).toHaveBeenLastCalledWith('f11')
    expect(radios()[2]).toHaveFocus()
    await user.keyboard('{ArrowUp}')
    expect(onChange).toHaveBeenLastCalledWith('f7')
  })

  it('sin valor no hay ninguna elegida (no inventa un formato)', () => {
    render(<Harness />)
    expect(radios().map((radio) => radio.checked)).toEqual([false, false, false])
  })

  it('disabled deshabilita los tres radios y no cambia el valor', async () => {
    const onChange = vi.fn()
    const user = userEvent.setup()
    render(<Harness initial="f7" disabled onChange={onChange} />)

    for (const radio of radios()) expect(radio).toBeDisabled()
    await user.click(screen.getByText('5 por lado'))
    expect(onChange).not.toHaveBeenCalled()
  })

  it('error: role=alert, aria-invalid y descripción con la ayuda y el error', () => {
    render(<Harness initial="f7" error="Formato no válido" />)

    expect(screen.getByRole('alert')).toHaveTextContent('Formato no válido')
    expect(group()).toHaveAttribute('aria-invalid', 'true')
    expect(group()).toHaveAccessibleDescription(`${TEAM_FORMAT_HINT} Formato no válido`)
  })

  it('el grupo es enfocable por código (los forms lo enfocan ante un error) con el id pedido', () => {
    render(<Harness id="team-format" />)
    const fieldset = document.getElementById('team-format')
    expect(fieldset).toBe(group())
    fieldset?.focus()
    expect(fieldset).toHaveFocus()
    expect(new Set(radios().map((radio) => radio.name))).toEqual(new Set(['team-format']))
  })

  it('variante pizarra: clases del artboard (tarjetas pze-format, radios ocultos con pzc-sr)', () => {
    render(<Harness initial="f7" variant="pizarra" error="x" />)

    expect(group()).toHaveClass('pzl-field')
    expect(group().querySelector('legend')).toHaveClass('pzc-label')
    for (const radio of radios()) {
      expect(radio).toHaveClass('pzc-sr')
      expect(radio.closest('label')).toHaveClass('pze-format')
    }
    expect(screen.getByRole('alert')).toHaveClass('pzl-error')
    expect(group().innerHTML).not.toMatch(/asfalto|tiza|superficie|rounded-cancha/)
  })

  it('variante por defecto (Multicancha, modal "Editar equipo"): la elegida va en asfalto y cada tarjeta mide ≥ 44 px', () => {
    render(<Harness initial="f11" />)

    const labels = radios().map((radio) => radio.closest('label') as HTMLLabelElement)
    expect(labels[2]).toHaveClass('bg-asfalto', 'text-white')
    expect(labels[0]).toHaveClass('bg-superficie', 'text-asfalto')
    for (const label of labels) {
      // min-h-16 = 64 px; el foco del radio oculto se pinta en la tarjeta.
      expect(label).toHaveClass('min-h-16', 'has-focus-visible:outline-3')
      expect(label.className).not.toMatch(/pze-|pzc-/)
    }
    for (const radio of radios()) expect(radio).toHaveClass('sr-only')
  })
})
