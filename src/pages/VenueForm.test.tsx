import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

/*
 * SCRUM-210: misma causa que NewVenue.test.tsx (ver su comentario y docs/CI.md). La mayoría de estos
 * tests recorre varios pasos del formulario: trabajo de CPU que en el runner self-hosted saturado
 * pasó de 5 s (hasta 18 de 29 tests en el peor job del 17-11). Además de pegar los datos de preparación
 * (`fillField`), el archivo usa el tope de 15 s de SCRUM-155: un test colgado sigue fallando.
 */
vi.setConfig({ testTimeout: 15_000 })

vi.mock('../services/comunas', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/comunas')>()),
  getComunas: vi.fn(),
  getCachedComunas: vi.fn(() => null),
}))
import { ApiError } from '../services/api'
import { getComunas } from '../services/comunas'
import { COMUNAS_FIXTURE, pickComuna } from '../test/comunas-fixtures'
import { fillField } from '../test/fill-field'
import { VenueForm } from './VenueForm'
import type { VenueFormValues } from './VenueForm'

function renderForm(
  overrides: Partial<Parameters<typeof VenueForm>[0]> = {},
): { onSubmit: ReturnType<typeof vi.fn> } {
  const onSubmit = vi.fn().mockResolvedValue(undefined)
  render(<VenueForm mode="create" onSubmit={onSubmit} {...overrides} />)
  return { onSubmit }
}

// SCRUM-210: estos helpers preparan el formulario para llegar a un paso; pegan cada valor (un
// `input` por campo) en vez de teclearlo letra a letra. Los tests que verifican el tecleo en sí
// (contador, Enter, foco al escribir) siguen usando `user.type` en su cuerpo.
async function fillStep1(user: ReturnType<typeof userEvent.setup>): Promise<void> {
  await fillField(user, screen.getByLabelText('Nombre de la cancha'), 'Cancha Los Robles')
  await user.click(screen.getByRole('button', { name: 'Fútbol' }))
}

async function fillStep2(user: ReturnType<typeof userEvent.setup>): Promise<void> {
  await fillField(user, screen.getByLabelText('Ciudad'), 'Córdoba')
  await pickComuna(user, 'Comuna', 'nunoa', 'Ñuñoa')
  await fillField(user, screen.getByLabelText('Dirección'), 'Av. Siempre Viva 742')
}

async function fillStep3(user: ReturnType<typeof userEvent.setup>): Promise<void> {
  await fillField(user, screen.getByLabelText('URL de la foto'), 'https://cdn.example.com/f1.jpg')
  await user.click(screen.getByRole('button', { name: 'Agregar' }))
}

async function reachConfirmStep(user: ReturnType<typeof userEvent.setup>): Promise<void> {
  await fillStep1(user)
  await user.click(screen.getByRole('button', { name: 'Siguiente' }))
  await fillStep2(user)
  await user.click(screen.getByRole('button', { name: 'Siguiente' }))
  await fillStep3(user)
  await user.click(screen.getByRole('button', { name: 'Siguiente' }))
}

describe('VenueForm (multi-paso)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(getComunas).mockResolvedValue(COMUNAS_FIXTURE)
  })

  it('paso 1: Siguiente deshabilitado sin nombre ni deporte (AC-F2)', async () => {
    const user = userEvent.setup()
    renderForm()

    const next = screen.getByRole('button', { name: 'Siguiente' })
    expect(next).toBeDisabled()

    await user.type(screen.getByLabelText('Nombre de la cancha'), 'Cancha')
    expect(next).toBeDisabled()

    await user.click(screen.getByRole('button', { name: 'Fútbol' }))
    expect(next).toBeEnabled()
  })

  it('paso 1: el contador del nombre refleja la longitud y el campo limita a 80', async () => {
    const user = userEvent.setup()
    renderForm()

    await user.type(screen.getByLabelText('Nombre de la cancha'), 'abc')
    expect(screen.getByText('3/80 caracteres')).toBeInTheDocument()
    expect(screen.getByLabelText('Nombre de la cancha')).toHaveAttribute('maxlength', '80')
  })

  it('paso 1: muestra error inline al vaciar el nombre o quitar el deporte', async () => {
    const user = userEvent.setup()
    renderForm()

    await user.type(screen.getByLabelText('Nombre de la cancha'), 'a')
    await user.clear(screen.getByLabelText('Nombre de la cancha'))
    expect(screen.getByText('Ingresa el nombre de la cancha')).toBeInTheDocument()
    expect(screen.getByLabelText('Nombre de la cancha')).toHaveAttribute('aria-invalid', 'true')

    await user.click(screen.getByRole('button', { name: 'Fútbol' }))
    await user.click(screen.getByRole('button', { name: 'Fútbol' }))
    expect(screen.getByText('Elige al menos un deporte')).toBeInTheDocument()
  })

  it('paso 1: permite elegir hasta 3 deportes', async () => {
    const user = userEvent.setup()
    renderForm()
    await user.click(screen.getByRole('button', { name: 'Fútbol' }))
    await user.click(screen.getByRole('button', { name: 'Básquetbol' }))
    await user.click(screen.getByRole('button', { name: 'Otro' }))
    expect(screen.getByRole('button', { name: 'Otro' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('paso 2: valida ciudad y dirección antes de avanzar (AC-F2)', async () => {
    const user = userEvent.setup()
    renderForm()
    await fillStep1(user)
    await user.click(screen.getByRole('button', { name: 'Siguiente' }))

    expect(screen.getByText('Paso 2 de 4: Ubicación')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Siguiente' })).toBeDisabled()

    await user.type(screen.getByLabelText('Ciudad'), 'a')
    await user.clear(screen.getByLabelText('Ciudad'))
    await user.type(screen.getByLabelText('Dirección'), 'abc')
    expect(screen.getByText('Ingresa la ciudad')).toBeInTheDocument()
    expect(screen.getByText('La dirección debe tener al menos 5 caracteres')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Siguiente' })).toBeDisabled()
    await user.clear(screen.getByLabelText('Dirección'))

    await fillStep2(user)
    await user.click(screen.getByRole('button', { name: 'Siguiente' }))
    expect(screen.getByText('Paso 3 de 4: Fotos')).toBeInTheDocument()
  })

  it('paso 2: lat sin lng bloquea el avance (AC-F2)', async () => {
    const user = userEvent.setup()
    renderForm()
    await fillStep1(user)
    await user.click(screen.getByRole('button', { name: 'Siguiente' }))
    await fillStep2(user)

    await user.click(screen.getByRole('button', { name: 'Avanzado (opcional)' }))
    await user.type(screen.getByLabelText('Latitud'), '-31.4')

    expect(screen.getByRole('button', { name: 'Siguiente' })).toBeDisabled()
    expect(screen.getByText('La latitud y la longitud van juntas')).toBeInTheDocument()

    await user.type(screen.getByLabelText('Longitud'), '-64.18')
    expect(screen.getByRole('button', { name: 'Siguiente' })).toBeEnabled()
  })

  it('paso 3: URL sin protocolo muestra error inline y no se agrega (AC-F2)', async () => {
    const user = userEvent.setup()
    renderForm()
    await fillStep1(user)
    await user.click(screen.getByRole('button', { name: 'Siguiente' }))
    await fillStep2(user)
    await user.click(screen.getByRole('button', { name: 'Siguiente' }))

    await fillField(user, screen.getByLabelText('URL de la foto'), 'cdn.example.com/f1.jpg')
    await user.click(screen.getByRole('button', { name: 'Agregar' }))

    expect(screen.getByText('La URL debe empezar con http:// o https://')).toBeInTheDocument()
    expect(screen.getByText('0 de 5 fotos')).toBeInTheDocument()
  })

  it('paso 3: agrega fotos válidas con previsualización y permite quitarlas', async () => {
    const user = userEvent.setup()
    renderForm()
    await fillStep1(user)
    await user.click(screen.getByRole('button', { name: 'Siguiente' }))
    await fillStep2(user)
    await user.click(screen.getByRole('button', { name: 'Siguiente' }))

    await fillStep3(user)

    expect(screen.getByText('1 de 5 fotos')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Foto 1 de la cancha' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Quitar foto 1' }))
    expect(screen.getByText('0 de 5 fotos')).toBeInTheDocument()
  })

  it('paso 1: Enter en el nombre no envía el formulario ni avanza', async () => {
    const user = userEvent.setup()
    const { onSubmit } = renderForm()

    await fillField(user, screen.getByLabelText('Nombre de la cancha'), 'Cancha Los Robles')
    await user.keyboard('{Enter}')

    expect(onSubmit).not.toHaveBeenCalled()
    expect(screen.getByLabelText('Nombre de la cancha')).toBeInTheDocument()
  })

  it('paso 3: Enter en la URL agrega la foto y NO envía el formulario (salto del paso 4)', async () => {
    const user = userEvent.setup()
    const { onSubmit } = renderForm()
    await fillStep1(user)
    await user.click(screen.getByRole('button', { name: 'Siguiente' }))
    await fillStep2(user)
    await user.click(screen.getByRole('button', { name: 'Siguiente' }))

    await fillField(user, screen.getByLabelText('URL de la foto'), 'https://cdn.example.com/f1.jpg')
    await user.keyboard('{Enter}')

    expect(onSubmit).not.toHaveBeenCalled()
    expect(screen.getByText('1 de 5 fotos')).toBeInTheDocument()
    expect(screen.getByLabelText('URL de la foto')).toHaveValue('')
  })

  it('paso 3: Enter con la URL vacía no envía el formulario', async () => {
    const user = userEvent.setup()
    const { onSubmit } = renderForm()
    await fillStep1(user)
    await user.click(screen.getByRole('button', { name: 'Siguiente' }))
    await fillStep2(user)
    await user.click(screen.getByRole('button', { name: 'Siguiente' }))

    await user.type(screen.getByLabelText('URL de la foto'), '{Enter}')

    expect(onSubmit).not.toHaveBeenCalled()
    expect(screen.getByText('0 de 5 fotos')).toBeInTheDocument()
  })

  it('el botón Confirmar es un nodo distinto de Siguiente (evita submit en el clic que llega al paso 4)', async () => {
    // En navegadores reales, si React reusa el <button> y le cambia type button→submit
    // dentro del mismo clic, el form se envía saltándose el paso de confirmación.
    // jsdom no reproduce ese submit, así que se fija la causa: nodos distintos.
    const user = userEvent.setup()
    const { onSubmit } = renderForm()
    await fillStep1(user)
    await user.click(screen.getByRole('button', { name: 'Siguiente' }))
    await fillStep2(user)
    await user.click(screen.getByRole('button', { name: 'Siguiente' }))
    await fillStep3(user)

    const next = screen.getByRole('button', { name: 'Siguiente' })
    await user.click(next)

    const confirm = screen.getByRole('button', { name: 'Confirmar registro' })
    expect(confirm).not.toBe(next)
    expect(next).not.toBeInTheDocument()
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('paso 3: no permite agregar la misma URL dos veces', async () => {
    const user = userEvent.setup()
    renderForm()
    await fillStep1(user)
    await user.click(screen.getByRole('button', { name: 'Siguiente' }))
    await fillStep2(user)
    await user.click(screen.getByRole('button', { name: 'Siguiente' }))

    await fillStep3(user)
    await fillStep3(user)

    expect(screen.getByText('Esa foto ya está agregada')).toBeInTheDocument()
    expect(screen.getByText('1 de 5 fotos')).toBeInTheDocument()
  })

  it('paso 3: oculta el input al llegar a 5 fotos', async () => {
    const user = userEvent.setup()
    renderForm()
    await fillStep1(user)
    await user.click(screen.getByRole('button', { name: 'Siguiente' }))
    await fillStep2(user)
    await user.click(screen.getByRole('button', { name: 'Siguiente' }))

    for (let i = 1; i <= 5; i += 1) {
      await fillField(user, screen.getByLabelText('URL de la foto'), `https://cdn.example.com/f${i}.jpg`)
      await user.click(screen.getByRole('button', { name: 'Agregar' }))
    }

    expect(screen.queryByLabelText('URL de la foto')).not.toBeInTheDocument()
    expect(screen.getByText('Llegaste al máximo de 5 fotos.')).toBeInTheDocument()
  })

  it('paso 4: muestra el resumen y confirma con onSubmit (AC-F1)', async () => {
    const user = userEvent.setup()
    const { onSubmit } = renderForm()
    await reachConfirmStep(user)

    expect(screen.getByText('Paso 4 de 4: Confirmar')).toBeInTheDocument()
    expect(screen.getByText('Cancha Los Robles')).toBeInTheDocument()
    expect(screen.getByText('Córdoba')).toBeInTheDocument()
    expect(screen.getByText('Av. Siempre Viva 742')).toBeInTheDocument()
    expect(screen.getByText('1 foto(s)')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Confirmar registro' }))

    expect(onSubmit).toHaveBeenCalledTimes(1)
    expect(onSubmit).toHaveBeenCalledWith({
      name: 'Cancha Los Robles',
      sports: ['futbol'],
      city: 'Córdoba',
      comunaId: 'nunoa',
      address: 'Av. Siempre Viva 742',
      lat: '',
      lng: '',
      photos: ['https://cdn.example.com/f1.jpg'],
    } satisfies VenueFormValues)
  })

  it('muestra estado de carga en el botón mientras confirma', async () => {
    const user = userEvent.setup()
    let resolveSubmit: () => void = () => undefined
    const onSubmit = vi.fn().mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          resolveSubmit = resolve
        }),
    )
    render(<VenueForm mode="create" onSubmit={onSubmit} />)
    await reachConfirmStep(user)

    await user.click(screen.getByRole('button', { name: 'Confirmar registro' }))

    const loadingButton = await screen.findByRole('button', { name: 'Registrando…' })
    expect(loadingButton).toBeDisabled()

    await act(async () => {
      resolveSubmit()
    })
  })

  it('mapea los errors[] del BE a los campos y salta al primer paso con error (AC-F3)', async () => {
    const user = userEvent.setup()
    const onSubmit = vi.fn().mockRejectedValue(
      new ApiError('Datos de cancha inválidos', 400, [
        { field: 'name', message: 'El nombre es obligatorio' },
        { field: 'city', message: 'La ciudad es obligatoria' },
      ]),
    )
    render(<VenueForm mode="create" onSubmit={onSubmit} />)
    await reachConfirmStep(user)

    await user.click(screen.getByRole('button', { name: 'Confirmar registro' }))

    expect(await screen.findByText('El nombre es obligatorio')).toBeInTheDocument()
    expect(screen.getByText('Paso 1 de 4: Nombre y deportes')).toBeInTheDocument()
    expect(onSubmit).toHaveBeenCalledTimes(1)
  })

  it('muestra el message del body como banner cuando no hay errores por campo', async () => {
    const user = userEvent.setup()
    const onSubmit = vi.fn().mockRejectedValue(new ApiError('La cancha está archivada', 409))
    render(<VenueForm mode="create" onSubmit={onSubmit} />)
    await reachConfirmStep(user)

    await user.click(screen.getByRole('button', { name: 'Confirmar registro' }))

    const banner = await screen.findByRole('alert')
    expect(banner).toHaveTextContent('La cancha está archivada')
    expect(screen.getByText('Paso 4 de 4: Confirmar')).toBeInTheDocument()
  })

  it('muestra el blockedNotice y deshabilita el guardado', async () => {
    const user = userEvent.setup()
    render(<VenueForm mode="edit" onSubmit={vi.fn()} blockedNotice="La cancha está archivada y no se puede editar." />)
    await reachConfirmStep(user)

    expect(screen.getByText('La cancha está archivada y no se puede editar.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Guardar cambios' })).toBeDisabled()
  })

  it('en modo edit usa títulos y botón de edición', () => {
    renderForm({ mode: 'edit' })
    expect(screen.getByRole('heading', { level: 1, name: 'Editar cancha' })).toBeInTheDocument()
  })

  it('el botón Atrás vuelve al paso anterior', async () => {
    const user = userEvent.setup()
    renderForm()
    await fillStep1(user)
    await user.click(screen.getByRole('button', { name: 'Siguiente' }))

    expect(screen.getByText('Paso 2 de 4: Ubicación')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Atrás' }))
    expect(screen.getByText('Paso 1 de 4: Nombre y deportes')).toBeInTheDocument()
  })

  it('foco: al tipear en un campo con error del BE el foco no salta a otro campo con error', async () => {
    const user = userEvent.setup()
    const onSubmit = vi.fn().mockRejectedValue(
      new ApiError('Datos de cancha inválidos', 400, [
        { field: 'city', message: 'La ciudad es obligatoria' },
        { field: 'address', message: 'La dirección es obligatoria' },
      ]),
    )
    render(<VenueForm mode="create" onSubmit={onSubmit} />)
    await reachConfirmStep(user)

    await user.click(screen.getByRole('button', { name: 'Confirmar registro' }))
    expect(await screen.findByText('La ciudad es obligatoria')).toBeInTheDocument()
    expect(screen.getByLabelText('Ciudad')).toHaveFocus()

    // El usuario pasa a la dirección (que también tiene error del BE) y tipea ahí.
    await user.click(screen.getByLabelText('Dirección'))
    await user.type(screen.getByLabelText('Dirección'), ' 1')

    expect(screen.getByLabelText('Dirección')).toHaveFocus()
    expect(screen.getByLabelText('Dirección')).toHaveValue('Av. Siempre Viva 742 1')
  })

  it('foco: un nuevo set de errores del BE vuelve a mover el foco al primer campo con error', async () => {
    const user = userEvent.setup()
    const onSubmit = vi.fn().mockRejectedValue(
      new ApiError('Datos de cancha inválidos', 400, [{ field: 'city', message: 'La ciudad es obligatoria' }]),
    )
    render(<VenueForm mode="create" onSubmit={onSubmit} />)
    await reachConfirmStep(user)
    await user.click(screen.getByRole('button', { name: 'Confirmar registro' }))
    expect(await screen.findByText('La ciudad es obligatoria')).toBeInTheDocument()

    await user.click(screen.getByLabelText('Dirección'))
    await user.click(screen.getByRole('button', { name: 'Siguiente' }))
    await user.click(screen.getByRole('button', { name: 'Siguiente' }))
    await user.click(screen.getByRole('button', { name: 'Confirmar registro' }))

    expect(await screen.findByText('La ciudad es obligatoria')).toBeInTheDocument()
    expect(screen.getByLabelText('Ciudad')).toHaveFocus()
  })

  it('paso 3: "Siguiente" con una URL válida sin "Agregar" la agrega y avanza', async () => {
    const user = userEvent.setup()
    const onSubmit = vi.fn().mockResolvedValue(undefined)
    render(<VenueForm mode="create" onSubmit={onSubmit} />)
    await fillStep1(user)
    await user.click(screen.getByRole('button', { name: 'Siguiente' }))
    await fillStep2(user)
    await user.click(screen.getByRole('button', { name: 'Siguiente' }))

    await fillField(user, screen.getByLabelText('URL de la foto'), 'https://cdn.example.com/pendiente.jpg')
    await user.click(screen.getByRole('button', { name: 'Siguiente' }))

    expect(screen.getByText('Paso 4 de 4: Confirmar')).toBeInTheDocument()
    expect(screen.getByText('1 foto(s)')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Confirmar registro' }))
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ photos: ['https://cdn.example.com/pendiente.jpg'] }),
    )
  })

  it('paso 3: "Siguiente" con una URL inválida sin "Agregar" muestra el error y NO avanza', async () => {
    const user = userEvent.setup()
    renderForm()
    await fillStep1(user)
    await user.click(screen.getByRole('button', { name: 'Siguiente' }))
    await fillStep2(user)
    await user.click(screen.getByRole('button', { name: 'Siguiente' }))

    await fillField(user, screen.getByLabelText('URL de la foto'), 'no-es-una-url')
    await user.click(screen.getByRole('button', { name: 'Siguiente' }))

    expect(screen.getByText('Paso 3 de 4: Fotos')).toBeInTheDocument()
    expect(screen.getByLabelText('URL de la foto')).toBeInvalid()
    expect(screen.getByLabelText('URL de la foto')).toHaveFocus()
    expect(screen.getByText('0 de 5 fotos')).toBeInTheDocument()
  })

  it('paso 3: "Siguiente" con una URL duplicada sin "Agregar" muestra el error y NO avanza', async () => {
    const user = userEvent.setup()
    renderForm()
    await fillStep1(user)
    await user.click(screen.getByRole('button', { name: 'Siguiente' }))
    await fillStep2(user)
    await user.click(screen.getByRole('button', { name: 'Siguiente' }))
    await fillStep3(user)

    await fillField(user, screen.getByLabelText('URL de la foto'), 'https://cdn.example.com/f1.jpg')
    await user.click(screen.getByRole('button', { name: 'Siguiente' }))

    expect(screen.getByText('Esa foto ya está agregada')).toBeInTheDocument()
    expect(screen.getByText('Paso 3 de 4: Fotos')).toBeInTheDocument()
    expect(screen.getByText('1 de 5 fotos')).toBeInTheDocument()
  })

  describe('comuna (SCRUM-47)', () => {
    it('AC-D6: el paso de Ubicación exige la comuna para avanzar', async () => {
      const user = userEvent.setup()
      renderForm()
      await fillStep1(user)
      await user.click(screen.getByRole('button', { name: 'Siguiente' }))
      await fillField(user, screen.getByLabelText('Ciudad'), 'Santiago')
      await fillField(user, screen.getByLabelText('Dirección'), 'Av. Grecia 2001')
      expect(screen.getByRole('button', { name: 'Siguiente' })).toBeDisabled()

      await pickComuna(user, 'Comuna', 'nunoa', 'Ñuñoa')
      expect(screen.getByRole('button', { name: 'Siguiente' })).toBeEnabled()

      // Quitarla muestra el error inline (campo tocado) y vuelve a bloquear.
      await user.click(screen.getByRole('button', { name: 'Quitar Ñuñoa' }))
      expect(screen.getByText('Elige la comuna de la cancha')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Siguiente' })).toBeDisabled()
    })

    it('el resumen muestra el nombre de la comuna elegida', async () => {
      const user = userEvent.setup()
      renderForm()
      await reachConfirmStep(user)
      expect(screen.getByText('Ñuñoa')).toBeInTheDocument()
    })

    it('AC-D5: un 400 con errors[comunaId] vuelve al paso 2 y lo muestra junto al campo', async () => {
      const user = userEvent.setup()
      const onSubmit = vi
        .fn()
        .mockRejectedValue(new ApiError('Datos inválidos', 400, [{ field: 'comunaId', message: 'Comuna inválida' }]))
      renderForm({ onSubmit })
      await reachConfirmStep(user)
      await user.click(screen.getByRole('button', { name: 'Confirmar registro' }))

      expect(await screen.findByText('Comuna inválida')).toBeInTheDocument()
      expect(screen.getByText('Paso 2 de 4: Ubicación')).toBeInTheDocument()
      expect(screen.getByRole('combobox', { name: 'Comuna' })).toHaveAttribute('aria-invalid', 'true')
    })
  })
})
