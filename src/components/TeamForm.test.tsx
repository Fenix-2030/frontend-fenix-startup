import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../services/api'
import { getComunas } from '../services/comunas'
import { COMUNAS_FIXTURE, NUNOA, findReadyCombobox } from '../test/comunas-fixtures'
import { TeamForm } from './TeamForm'
import type { TeamFormProps } from './TeamForm'

vi.mock('../services/comunas', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/comunas')>()),
  getComunas: vi.fn(),
  getCachedComunas: vi.fn(() => null),
}))

const logout = vi.fn()
vi.mock('../context/auth-context', () => ({
  useAuth: () => ({ logout }),
}))

function setup(onSubmit = vi.fn().mockResolvedValue(undefined), onCancel?: () => void) {
  render(
    <TeamForm
      initialValues={{ name: '', sport: 'futbol', logoUrl: '', comunaIds: [] }}
      onSubmit={onSubmit}
      submitLabel="Guardar"
      submittingLabel="Guardando…"
      fallbackError="Falló"
      onCancel={onCancel}
    />,
  )
  return { onSubmit, user: userEvent.setup() }
}

describe('TeamForm', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(getComunas).mockResolvedValue(COMUNAS_FIXTURE)
  })

  it('foco al primer campo con error del cliente (nombre antes que logo)', async () => {
    const { user, onSubmit } = setup()
    await user.type(screen.getByLabelText('Logo del equipo (opcional)'), 'no-url')
    await user.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(screen.getByLabelText('Nombre del equipo')).toHaveFocus()
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('foco al logo si solo el logo es inválido', async () => {
    const { user } = setup()
    await user.type(screen.getByLabelText('Nombre del equipo'), 'Pumas')
    await user.type(screen.getByLabelText('Logo del equipo (opcional)'), 'no-url')
    await user.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(screen.getByLabelText('Logo del equipo (opcional)')).toHaveFocus()
  })

  it('error 400 del backend: foco al primer campo con error ya rehabilitado', async () => {
    const onSubmit = vi
      .fn()
      .mockRejectedValue(
        new ApiError('Datos inválidos', 400, [{ field: 'logoUrl', message: 'Logo no permitido' }]),
      )
    const { user } = setup(onSubmit)
    await user.type(screen.getByLabelText('Nombre del equipo'), 'Pumas')
    await user.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(await screen.findByText('Logo no permitido')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByLabelText('Logo del equipo (opcional)')).toHaveFocus())
  })

  it('no mueve el foco mientras se tipea con errores visibles', async () => {
    const { user } = setup()
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(screen.getByLabelText('Nombre del equipo')).toHaveFocus()

    await user.click(screen.getByLabelText('Logo del equipo (opcional)'))
    await user.type(screen.getByLabelText('Logo del equipo (opcional)'), 'abc')

    expect(screen.getByLabelText('Logo del equipo (opcional)')).toHaveFocus()
  })

  it('sin logo envía logoUrl null y valores recortados', async () => {
    const { user, onSubmit } = setup()
    await user.type(screen.getByLabelText('Nombre del equipo'), '  Pumas ')
    await user.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(onSubmit).toHaveBeenCalledWith({
      name: 'Pumas',
      sport: 'futbol',
      logoUrl: null,
      comunaIds: [],
      format: null,
    })
  })

  it('error no-ApiError muestra el mensaje general; 401 cierra sesión', async () => {
    const onSubmit = vi
      .fn()
      .mockRejectedValueOnce(new Error('boom'))
      .mockRejectedValueOnce(new ApiError('x', 401))
    const { user } = setup(onSubmit)
    await user.type(screen.getByLabelText('Nombre del equipo'), 'Pumas')
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Falló')

    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    await waitFor(() => expect(logout).toHaveBeenCalledTimes(1))
  })

  it('con onCancel muestra Cancelar', async () => {
    const onCancel = vi.fn()
    const { user } = setup(undefined, onCancel)
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(onCancel).toHaveBeenCalledTimes(1)
  })

  describe('comunas', () => {
    function setupWithComunas(props: Partial<TeamFormProps> = {}) {
      const onSubmit = vi.fn().mockResolvedValue(undefined)
      render(
        <TeamForm
          initialValues={{ name: 'Pumas', sport: 'futbol', logoUrl: '', comunaIds: ['nunoa'] }}
          knownComunas={[NUNOA]}
          onSubmit={onSubmit}
          submitLabel="Guardar"
          submittingLabel="Guardando…"
          fallbackError="Falló"
          {...props}
        />,
      )
      return { onSubmit, user: userEvent.setup() }
    }

    it('muestra las comunas iniciales como chips y las envía en los valores', async () => {
      const { user, onSubmit } = setupWithComunas()
      await findReadyCombobox('Comunas del equipo')
      expect(screen.getByRole('button', { name: 'Quitar Ñuñoa' })).toBeInTheDocument()
      expect(screen.getByText('1/5')).toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: 'Guardar' }))
      expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ comunaIds: ['nunoa'] }))
    })

    it('comunasRequired: no deja guardar sin comunas y enfoca el selector', async () => {
      const { user, onSubmit } = setupWithComunas({ comunasRequired: true })
      await findReadyCombobox('Comunas del equipo')
      await user.click(screen.getByRole('button', { name: 'Quitar Ñuñoa' }))
      await user.click(screen.getByRole('button', { name: 'Guardar' }))

      expect(screen.getByText('Elige entre 1 y 5 comunas')).toBeInTheDocument()
      expect(screen.getByRole('combobox', { name: 'Comunas del equipo' })).toHaveFocus()
      expect(onSubmit).not.toHaveBeenCalled()
    })

    it('sin comunasRequired permite enviar sin comunas (crear: el BE copia las del capitán)', async () => {
      const { user, onSubmit } = setupWithComunas()
      await findReadyCombobox('Comunas del equipo')
      await user.click(screen.getByRole('button', { name: 'Quitar Ñuñoa' }))
      await user.click(screen.getByRole('button', { name: 'Guardar' }))
      expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ comunaIds: [] }))
    })

    it('AC-D5: un 400 con errors[comunaIds] se muestra junto al selector y lo enfoca', async () => {
      const onSubmit = vi
        .fn()
        .mockRejectedValue(new ApiError('Datos inválidos', 400, [{ field: 'comunaIds', message: 'Hay comunas repetidas' }]))
      const { user } = setupWithComunas({ onSubmit })
      await findReadyCombobox('Comunas del equipo')
      await user.click(screen.getByRole('button', { name: 'Guardar' }))

      expect(await screen.findByText('Hay comunas repetidas')).toBeInTheDocument()
      const combobox = screen.getByRole('combobox', { name: 'Comunas del equipo' })
      expect(combobox).toHaveAttribute('aria-invalid', 'true')
      await waitFor(() => expect(combobox).toHaveFocus())
    })
  })

  describe('SCRUM-221 · formato ("¿Qué juegan?")', () => {
    function setupWithFormat(props: Partial<TeamFormProps> = {}) {
      const onSubmit = vi.fn().mockResolvedValue(undefined)
      render(
        <TeamForm
          initialValues={{ name: 'Pumas', sport: 'futbol', logoUrl: '', comunaIds: [], format: 'f7' }}
          onSubmit={onSubmit}
          submitLabel="Guardar"
          submittingLabel="Guardando…"
          fallbackError="Falló"
          {...props}
        />,
      )
      return { onSubmit, user: userEvent.setup() }
    }

    const group = () => screen.getByRole('radiogroup', { name: '¿Qué juegan?' })
    const radio = (name: string) => within(group()).getByRole('radio', { name })

    it('es un radiogroup con F5, F7 y F11, con su ayuda como descripción', () => {
      setupWithFormat()
      expect(within(group()).getAllByRole('radio').map((input) => (input as HTMLInputElement).value)).toEqual([
        'f5',
        'f7',
        'f11',
      ])
      expect(radio('F7 7 por lado')).toBeChecked()
      expect(group()).toHaveAccessibleDescription('Define cuántos cupos tiene tu pizarra. Puedes cambiarlo después.')
    })

    it('sin formato inicial (equipo anterior o backend sin el campo) no hay tarjeta elegida y va null', async () => {
      const { user, onSubmit } = setup()
      await user.type(screen.getByLabelText('Nombre del equipo'), 'Pumas')
      for (const input of within(group()).getAllByRole('radio')) expect(input).not.toBeChecked()

      await user.click(screen.getByRole('button', { name: 'Guardar' }))
      expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ format: null }))
    })

    it.each([undefined, null, 'f9'])('formato inicial %j se trata como "sin formato"', (format) => {
      setupWithFormat({
        initialValues: { name: 'Pumas', sport: 'futbol', logoUrl: '', comunaIds: [], format: format as never },
      })
      for (const input of within(group()).getAllByRole('radio')) expect(input).not.toBeChecked()
    })

    it('elegir otra tarjeta cambia el valor enviado', async () => {
      const { user, onSubmit } = setupWithFormat()
      await user.click(radio('F11 11 por lado'))
      await user.click(screen.getByRole('button', { name: 'Guardar' }))

      expect(onSubmit).toHaveBeenCalledWith({
        name: 'Pumas',
        sport: 'futbol',
        logoUrl: null,
        comunaIds: [],
        format: 'f11',
      })
    })

    it('con otro deporte las tarjetas desaparecen y el formato viaja en null', async () => {
      const { user, onSubmit } = setupWithFormat()
      await user.selectOptions(screen.getByLabelText('Deporte'), 'basquetbol')
      expect(screen.queryByRole('radiogroup', { name: '¿Qué juegan?' })).not.toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: 'Guardar' }))
      expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ sport: 'basquetbol', format: null }))

      // Al volver a fútbol se conserva lo elegido.
      await user.selectOptions(screen.getByLabelText('Deporte'), 'futbol')
      expect(radio('F7 7 por lado')).toBeChecked()
    })

    it('un 400 en `format` se muestra en el grupo y le da el foco; con otro deporte cae en el aviso general', async () => {
      const onSubmit = vi
        .fn()
        .mockRejectedValue(new ApiError('Datos inválidos', 400, [{ field: 'format', message: 'Formato no válido' }]))
      const { user } = setupWithFormat({ onSubmit })
      await user.click(screen.getByRole('button', { name: 'Guardar' }))

      expect(await screen.findByText('Formato no válido')).toBeInTheDocument()
      await waitFor(() => expect(group()).toHaveFocus())

      await user.selectOptions(screen.getByLabelText('Deporte'), 'otro')
      await user.click(screen.getByRole('button', { name: 'Guardar' }))
      await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Datos inválidos'))
    })

    it('mientras se envía, las tarjetas quedan deshabilitadas', async () => {
      const onSubmit = vi.fn(() => new Promise<void>(() => undefined))
      const { user } = setupWithFormat({ onSubmit })
      await user.click(screen.getByRole('button', { name: 'Guardar' }))
      await screen.findByRole('button', { name: 'Guardando…' })
      for (const input of within(group()).getAllByRole('radio')) expect(input).toBeDisabled()
    })
  })

  it('un 400 cuyos errores no son de ningún campo del formulario muestra el aviso general', async () => {
    const onSubmit = vi
      .fn()
      .mockRejectedValue(new ApiError('Debes enviar al menos un campo', 400, [{ field: 'body', message: 'x' }]))
    const { user } = setup(onSubmit)
    await user.type(screen.getByLabelText('Nombre del equipo'), 'Pumas')
    await user.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Debes enviar al menos un campo')
  })

  it('review #1: Enter en el selector con una búsqueda sin coincidencias no envía el form', async () => {
    const { user, onSubmit } = setup()
    await user.type(screen.getByLabelText('Nombre del equipo'), 'Pumas')
    const combobox = await findReadyCombobox('Comunas del equipo')
    await user.type(combobox, 'zzz{Enter}')
    expect(onSubmit).not.toHaveBeenCalled()
  })
})
