import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { FormField } from './FormField'
import type { FormFieldProps } from './FormField'
import { INPUT_CLASS, TEXTAREA_CLASS } from './ui/styles'

function renderField(props: Partial<FormFieldProps> = {}) {
  const onChange = vi.fn()
  render(<FormField id="email" name="email" label="Email" value="" onChange={onChange} {...props} />)
  return { onChange, input: screen.getByLabelText(props.label ?? 'Email') }
}

describe('FormField', () => {
  describe('sin variante (TeamForm, VenueForm)', () => {
    it('sigue con INPUT_CLASS y el error del sistema anterior', () => {
      const { input } = renderField({ error: 'Ingresa tu email' })
      expect(input.className).toBe(INPUT_CLASS)
      expect(input.className).not.toContain('pzl-input')
      const error = screen.getByRole('alert')
      expect(error.className).not.toContain('pzl-error')
      expect(input).toHaveAttribute('aria-describedby', error.id)
    })

    it('el textarea sigue con TEXTAREA_CLASS', () => {
      const { input } = renderField({ multiline: true })
      expect(input.tagName).toBe('TEXTAREA')
      expect(input.className).toBe(TEXTAREA_CLASS)
    })
  })

  describe('variant="pizarra" (SCRUM-132, D-a)', () => {
    it('usa pzl-field, pzc-label y pzl-input con el label visible y asociado', () => {
      const { input } = renderField({ variant: 'pizarra' })
      expect(input.className).toBe('pzl-input')
      const label = document.querySelector('label[for="email"]')
      expect(label?.className).toBe('pzc-label')
      expect(label).toHaveTextContent('Email')
      expect(input.parentElement?.className).toBe('pzl-field')
      expect(input).not.toHaveAttribute('aria-invalid')
      expect(input).not.toHaveAttribute('aria-describedby')
    })

    it('asocia el hint con aria-describedby mientras no hay error', () => {
      const { input } = renderField({ variant: 'pizarra', hint: 'Mínimo 8 caracteres' })
      const hint = screen.getByText('Mínimo 8 caracteres')
      expect(hint.className).toBe('pzc-muted')
      expect(hint.id).not.toBe('')
      expect(input).toHaveAttribute('aria-describedby', hint.id)
    })

    it('con error usa pzl-error (role=alert), aria-invalid y aria-describedby, y oculta el hint', () => {
      const { input } = renderField({ variant: 'pizarra', hint: 'Mínimo 8 caracteres', error: 'Ingresa tu email' })
      const error = screen.getByRole('alert')
      expect(error).toHaveTextContent('Ingresa tu email')
      expect(error.className).toBe('pzl-error')
      expect(input).toHaveAttribute('aria-invalid', 'true')
      expect(input).toHaveAttribute('aria-describedby', error.id)
      expect(screen.queryByText('Mínimo 8 caracteres')).toBeNull()
    })

    it('mantiene type, autoComplete, disabled y onChange', async () => {
      const user = userEvent.setup()
      const { input, onChange } = renderField({ variant: 'pizarra', type: 'password', autoComplete: 'current-password' })
      expect(input).toHaveAttribute('type', 'password')
      expect(input).toHaveAttribute('autocomplete', 'current-password')
      await user.type(input, 'x')
      expect(onChange).toHaveBeenCalledWith('x')
    })

    it('SCRUM-223: inputMode llega al input (teclado numérico para montos) y sin la prop no se agrega', () => {
      const numeric = renderField({ variant: 'pizarra', id: 'precio', label: 'Precio', inputMode: 'numeric' })
      expect(numeric.input).toHaveAttribute('inputmode', 'numeric')
      expect(numeric.input).toHaveAttribute('type', 'text')

      const plain = renderField({ variant: 'pizarra', id: 'nota', label: 'Nota' })
      expect(plain.input).not.toHaveAttribute('inputmode')
    })

    it('deshabilitado no acepta escritura', async () => {
      const user = userEvent.setup()
      const { input, onChange } = renderField({ variant: 'pizarra', disabled: true })
      expect(input).toBeDisabled()
      await user.type(input, 'x')
      expect(onChange).not.toHaveBeenCalled()
    })

    it('el textarea usa pzl-input', () => {
      const { input } = renderField({ variant: 'pizarra', multiline: true })
      expect(input.tagName).toBe('TEXTAREA')
      expect(input.className).toContain('pzl-input')
    })
  })
})
