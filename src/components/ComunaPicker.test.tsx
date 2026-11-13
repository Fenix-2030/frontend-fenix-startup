import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getCachedComunas, getComunas } from '../services/comunas'
import { COMUNAS_FIXTURE, NUNOA, findReadyCombobox } from '../test/comunas-fixtures'
import { ComunaPicker, ComunaSelect } from './ComunaPicker'

vi.mock('../services/comunas', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/comunas')>()),
  getComunas: vi.fn(),
  getCachedComunas: vi.fn(() => null),
}))

const LABEL = 'Comunas donde juegas'

/** Wrapper controlado: el picker es controlado por `value`/`onChange`. */
function Harness({
  initial = [],
  onChangeSpy = vi.fn(),
  error,
}: {
  initial?: string[]
  onChangeSpy?: (ids: string[]) => void
  error?: string
}) {
  const [value, setValue] = useState<string[]>(initial)
  return (
    <ComunaPicker
      id="comunaIds"
      label={LABEL}
      value={value}
      onChange={(ids) => {
        onChangeSpy(ids)
        setValue(ids)
      }}
      hint="Elige hasta 5"
      error={error}
    />
  )
}

/**
 * Chips elegidos (por selector, no por rol): con la lista abierta Base UI deja `aria-hidden` lo que rodea al
 * input y al listbox (patrón modal del combobox; la región aria-live queda fuera de eso).
 */
function chips(): string[] {
  const list = document.querySelector<HTMLElement>('ul[aria-label="Comunas elegidas"]')
  if (!list) {
    return []
  }
  return within(list)
    .getAllByRole('listitem', { hidden: true })
    .map((item) => item.textContent?.replace('✕', '').trim() ?? '')
}

function liveRegion(): HTMLElement {
  const region = document.querySelector('[aria-live="polite"]')
  if (!(region instanceof HTMLElement)) {
    throw new Error('sin región aria-live')
  }
  return region
}

describe('ComunaPicker', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(getComunas).mockResolvedValue(COMUNAS_FIXTURE)
    vi.mocked(getCachedComunas).mockReturnValue(null)
  })

  it('muestra el estado de carga y luego habilita el combobox', async () => {
    render(<Harness />)
    expect(screen.getByRole('status')).toHaveTextContent('Cargando comunas…')
    expect(screen.getByRole('combobox', { name: LABEL })).toBeDisabled()

    const input = await findReadyCombobox(LABEL)
    expect(input).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('con el catálogo en caché arranca listo, sin estado de carga', () => {
    vi.mocked(getCachedComunas).mockReturnValue(COMUNAS_FIXTURE)
    render(<Harness />)
    expect(screen.getByRole('combobox', { name: LABEL })).toBeEnabled()
    expect(screen.queryByText('Cargando comunas…')).not.toBeInTheDocument()
  })

  it('error de carga: muestra el mensaje y Reintentar vuelve a pedir el catálogo', async () => {
    const user = userEvent.setup()
    vi.mocked(getComunas).mockRejectedValueOnce(new Error('red'))
    render(<Harness />)

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('No pudimos cargar las comunas')
    await user.click(within(alert).getByRole('button', { name: 'Reintentar' }))

    await findReadyCombobox(LABEL)
    expect(getComunas).toHaveBeenCalledTimes(2)
    expect(screen.queryByText('No pudimos cargar las comunas')).not.toBeInTheDocument()
  })

  it('filtra sin distinguir tildes ni mayúsculas ("nunoa" encuentra Ñuñoa)', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    const input = await findReadyCombobox(LABEL)

    await user.type(input, 'nunoa')
    expect(input).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual(['Ñuñoa'])

    await user.clear(input)
    await user.type(input, 'MAIPU')
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual(['Maipú'])

    await user.clear(input)
    await user.type(input, 'las')
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual(['Las Condes'])
  })

  it('sin coincidencias muestra un aviso y cierra la lista', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    const input = await findReadyCombobox(LABEL)
    await user.type(input, 'zzz')
    expect(screen.getByText('No encontramos comunas con ese nombre')).toBeInTheDocument()
    expect(input).toHaveAttribute('aria-expanded', 'false')
  })

  it('click en una opción la agrega como chip y actualiza el contador', async () => {
    const user = userEvent.setup()
    const onChangeSpy = vi.fn()
    render(<Harness onChangeSpy={onChangeSpy} />)
    const input = await findReadyCombobox(LABEL)
    expect(screen.getByText('0/5')).toBeInTheDocument()

    await user.type(input, 'ñuñ')
    await user.click(screen.getByRole('option', { name: 'Ñuñoa' }))

    expect(onChangeSpy).toHaveBeenLastCalledWith(['nunoa'])
    expect(chips()).toEqual(['Ñuñoa'])
    expect(screen.getByText('1/5')).toBeInTheDocument()
    expect(input).toHaveValue('')
    expect(liveRegion()).toHaveTextContent('Ñuñoa agregada')
    // Multi: la lista sigue abierta y la opción queda marcada.
    expect(screen.getByRole('option', { name: 'Ñuñoa' })).toHaveAttribute('aria-selected', 'true')
  })

  it('click en una opción ya elegida la quita', async () => {
    const user = userEvent.setup()
    render(<Harness initial={['nunoa']} />)
    const input = await findReadyCombobox(LABEL)
    await user.click(input)
    await user.click(screen.getByRole('option', { name: 'Ñuñoa' }))
    expect(chips()).toEqual([])
    expect(liveRegion()).toHaveTextContent('Ñuñoa quitada')
  })

  it('el botón "Quitar <comuna>" del chip la quita y devuelve el foco al input', async () => {
    const user = userEvent.setup()
    render(<Harness initial={['nunoa', 'macul']} />)
    const input = await findReadyCombobox(LABEL)

    await user.click(screen.getByRole('button', { name: 'Quitar Ñuñoa' }))

    expect(chips()).toEqual(['Macul'])
    expect(input).toHaveFocus()
  })

  it('AC-D2: al llegar a 5 deshabilita las demás opciones y anuncia "Máximo 5 comunas"', async () => {
    const user = userEvent.setup()
    render(<Harness initial={['la-florida', 'las-condes', 'macul', 'maipu']} />)
    const input = await findReadyCombobox(LABEL)

    await user.type(input, 'nunoa')
    await user.click(screen.getByRole('option', { name: 'Ñuñoa' }))

    expect(screen.getByText('5/5')).toBeInTheDocument()
    expect(liveRegion()).toHaveTextContent('Máximo 5 comunas')
    expect(screen.getByText(/Llegaste al máximo de 5 comunas/)).toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'Providencia' })).toHaveAttribute('aria-disabled', 'true')
    expect(screen.getByRole('option', { name: 'Ñuñoa' })).not.toHaveAttribute('aria-disabled')

    // Intentar elegir una deshabilitada no la agrega y vuelve a anunciar el máximo.
    await user.click(screen.getByRole('option', { name: 'Providencia' }))
    expect(chips()).toHaveLength(5)
    expect(liveRegion()).toHaveTextContent('Máximo 5 comunas')
    // Un segundo intento idéntico se vuelve a anunciar (texto distinto para aria-live).
    const first = liveRegion().textContent
    await user.click(screen.getByRole('option', { name: 'Santiago' }))
    expect(liveRegion().textContent).not.toBe(first)
    expect(liveRegion()).toHaveTextContent('Máximo 5 comunas')
  })

  it('AC-D2: teclado — flechas recorren, Enter elige y NO envía el form, Escape cierra', async () => {
    const user = userEvent.setup()
    const onSubmit = vi.fn((event: Event) => event.preventDefault())
    render(
      <form onSubmit={(event) => onSubmit(event.nativeEvent)}>
        <Harness />
      </form>,
    )
    const input = await findReadyCombobox(LABEL)
    input.focus()

    await user.keyboard('{ArrowDown}')
    expect(input).toHaveAttribute('aria-expanded', 'true')
    const options = screen.getAllByRole('option')
    expect(input).toHaveAttribute('aria-activedescendant', options[0].id)

    await user.keyboard('{ArrowDown}{ArrowDown}')
    expect(input).toHaveAttribute('aria-activedescendant', options[2].id)
    await user.keyboard('{ArrowUp}')
    expect(input).toHaveAttribute('aria-activedescendant', options[1].id)

    await user.keyboard('{Enter}')
    expect(chips()).toEqual(['Las Condes'])
    expect(onSubmit).not.toHaveBeenCalled()

    await user.keyboard('{Escape}')
    expect(input).toHaveAttribute('aria-expanded', 'false')
    expect(input).not.toHaveAttribute('aria-activedescendant')
  })

  it('teclado — ArrowUp abre en la última opción y las flechas ciclan', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    const input = await findReadyCombobox(LABEL)
    input.focus()

    await user.keyboard('{ArrowUp}')
    const options = screen.getAllByRole('option')
    expect(input).toHaveAttribute('aria-activedescendant', options[options.length - 1].id)
    await user.keyboard('{ArrowDown}')
    expect(input).toHaveAttribute('aria-activedescendant', options[0].id)
    await user.keyboard('{ArrowUp}')
    expect(input).toHaveAttribute('aria-activedescendant', options[options.length - 1].id)
  })

  it('teclado — escribir y Enter elige la primera coincidencia', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    const input = await findReadyCombobox(LABEL)
    await user.type(input, 'provi{Enter}')
    expect(chips()).toEqual(['Providencia'])
  })

  it('teclado — Escape con la lista cerrada limpia la búsqueda', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    const input = await findReadyCombobox(LABEL)
    await user.type(input, 'zzz')
    await user.keyboard('{Escape}')
    expect(input).toHaveValue('')
  })

  it('teclado — Backspace con el input vacío quita la última comuna', async () => {
    const user = userEvent.setup()
    render(<Harness initial={['nunoa', 'macul']} />)
    const input = await findReadyCombobox(LABEL)
    input.focus()

    await user.keyboard('{Backspace}')
    expect(chips()).toEqual(['Ñuñoa'])
    expect(liveRegion()).toHaveTextContent('Macul quitada')

    // Con texto en la búsqueda, Backspace borra texto y no quita chips.
    await user.type(input, 'ab{Backspace}')
    expect(chips()).toEqual(['Ñuñoa'])
  })

  it('Tab y blur cierran la lista', async () => {
    const user = userEvent.setup()
    render(
      <>
        <Harness />
        <button type="button">Siguiente</button>
      </>,
    )
    const input = await findReadyCombobox(LABEL)
    await user.click(input)
    expect(input).toHaveAttribute('aria-expanded', 'true')
    await user.tab()
    expect(input).toHaveAttribute('aria-expanded', 'false')
    expect(screen.getByRole('button', { name: 'Siguiente' })).toHaveFocus()
  })

  it('a11y: combobox con aria-controls a un listbox y descripción con contador + error', async () => {
    const user = userEvent.setup()
    render(<Harness error="Elige entre 1 y 5 comunas" />)
    const input = await findReadyCombobox(LABEL)
    expect(input).toHaveAttribute('aria-haspopup', 'listbox')
    expect(screen.getByRole('alert')).toHaveTextContent('Elige entre 1 y 5 comunas')
    // Base UI pone aria-controls mientras la lista está desplegada (ARIA 1.2).
    await user.click(input)
    const listboxId = input.getAttribute('aria-controls')
    expect(listboxId).toBeTruthy()
    expect(document.getElementById(listboxId ?? '')).toHaveAttribute('role', 'listbox')
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(input).toHaveAccessibleDescription(/0 de 5 comunas elegidas.*Elige entre 1 y 5 comunas/)
  })

  it('usa knownComunas para nombrar chips antes de que cargue el catálogo', () => {
    vi.mocked(getComunas).mockReturnValue(new Promise(() => undefined))
    render(
      <ComunaPicker id="c" label={LABEL} value={['nunoa', 'desconocida']} onChange={vi.fn()} knownComunas={[NUNOA]} />,
    )
    expect(chips()).toEqual(['Ñuñoa', 'desconocida'])
  })

  it('hover sobre una opción la marca como activa', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    const input = await findReadyCombobox(LABEL)
    await user.click(input)
    const macul = screen.getByRole('option', { name: 'Macul' })
    await user.hover(macul)
    expect(input).toHaveAttribute('aria-activedescendant', macul.id)
  })

  it('review #1: Enter con una búsqueda sin coincidencias NO envía el formulario', async () => {
    const user = userEvent.setup()
    const onSubmit = vi.fn((event: Event) => event.preventDefault())
    render(
      <form onSubmit={(event) => onSubmit(event.nativeEvent)}>
        <Harness />
        <button type="submit">Enviar</button>
      </form>,
    )
    const input = await findReadyCombobox(LABEL)
    await user.type(input, 'zzz{Enter}')
    expect(onSubmit).not.toHaveBeenCalled()

    // Con la búsqueda vacía y la lista cerrada, Enter sigue el comportamiento nativo del form.
    await user.clear(input)
    await user.keyboard('{Escape}{Enter}')
    expect(onSubmit).toHaveBeenCalledTimes(1)
  })

  it('review #1: Enter sobre una opción deshabilitada (máximo) limpia la búsqueda y no envía', async () => {
    const user = userEvent.setup()
    const onSubmit = vi.fn((event: Event) => event.preventDefault())
    render(
      <form onSubmit={(event) => onSubmit(event.nativeEvent)}>
        <Harness initial={['la-florida', 'las-condes', 'macul', 'maipu', 'nunoa']} />
      </form>,
    )
    const input = await findReadyCombobox(LABEL)
    await user.type(input, 'provi{Enter}')
    expect(input).toHaveValue('')
    expect(chips()).toHaveLength(5)
    expect(liveRegion()).toHaveTextContent('Máximo 5 comunas')
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('review #3: elegir con el mouse no roba el foco del input ni cierra la lista (multi)', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    const input = await findReadyCombobox(LABEL)
    await user.click(input)
    await user.click(screen.getByRole('option', { name: 'Macul' }))
    await user.click(screen.getByRole('option', { name: 'Maipú' }))
    expect(input).toHaveFocus()
    expect(input).toHaveAttribute('aria-expanded', 'true')
    expect(chips()).toEqual(['Macul', 'Maipú'])
  })

  it('review #5: con el catálogo caído, el id del campo pasa a "Reintentar" (los forms lo enfocan)', async () => {
    vi.mocked(getComunas).mockRejectedValueOnce(new Error('red'))
    render(<Harness />)
    const retry = await screen.findByRole('button', { name: 'Reintentar' })
    expect(retry).toHaveAttribute('id', 'comunaIds')
    document.getElementById('comunaIds')?.focus()
    expect(retry).toHaveFocus()
  })
})

/** Clases del sistema anterior (Multicancha) que la variante Pizarra no debe dejar (AC1). */
const LEGACY = /(^|[-:/ ])(tiza|losa|pasto|asfalto|superficie|cancha|cono|cono-texto|shadow-pintada|rounded-cancha)(\b|$)/

function legacyOffenders(root: Element): string[] {
  return [root, ...Array.from(root.querySelectorAll('*'))]
    .filter((el) => LEGACY.test(el.getAttribute('class') ?? ''))
    .map((el) => el.outerHTML.slice(0, 80))
}

describe('ComunaPicker variante Pizarra (SCRUM-136)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(getComunas).mockResolvedValue(COMUNAS_FIXTURE)
    vi.mocked(getCachedComunas).mockReturnValue(null)
  })

  function PizarraHarness({ initial = [], error }: { initial?: string[]; error?: string }) {
    const [value, setValue] = useState<string[]>(initial)
    return (
      <main className="pz-app">
        <ComunaPicker id="comunaIds" label={LABEL} value={value} onChange={setValue} hint="Elige hasta 5" error={error} variant="pizarra" />
      </main>
    )
  }

  it('AC1: sin clases del sistema anterior (cerrado, abierto con chips y con error); input pzl-input', async () => {
    const user = userEvent.setup()
    render(<PizarraHarness initial={['nunoa']} error="Elige entre 1 y 5 comunas" />)
    const input = await findReadyCombobox(LABEL)
    const root = document.querySelector('[data-variant="pizarra"]')
    expect(root).not.toBeNull()
    expect(input).toHaveClass('pzl-input')
    expect(screen.getByText(LABEL)).toHaveClass('pzc-label')
    expect(screen.getByRole('alert')).toHaveClass('pzl-error')
    expect(legacyOffenders(root as Element)).toEqual([])

    await user.click(input)
    expect(screen.getByRole('listbox')).toBeInTheDocument()
    expect(legacyOffenders(root as Element)).toEqual([])
    expect(document.querySelector('[data-slot="combobox-content"]')).toHaveClass('bg-popover', 'rounded-pz')
  })

  it('AC1: sin la prop de variante queda el estilo de siempre (Multicancha)', async () => {
    render(<Harness />)
    const input = await findReadyCombobox(LABEL)
    expect(input).toHaveClass('rounded-cancha', 'border-tiza', 'bg-superficie')
    expect(input.closest('[data-variant="default"]')).not.toBeNull()
  })

  it('AC2: busca, elige varias con teclado (aria-activedescendant), llega al máximo y quita chips', async () => {
    const user = userEvent.setup()
    render(<PizarraHarness initial={['la-florida', 'las-condes', 'macul']} />)
    const input = await findReadyCombobox(LABEL)

    await user.type(input, 'nun')
    const nunoa = screen.getByRole('option', { name: 'Ñuñoa' })
    expect(input).toHaveAttribute('aria-activedescendant', nunoa.id)
    await user.keyboard('{Enter}')
    expect(chips()).toEqual(['La Florida', 'Las Condes', 'Macul', 'Ñuñoa'])

    await user.type(input, 'maip{Enter}')
    expect(chips()).toHaveLength(5)
    expect(liveRegion()).toHaveTextContent('Maipú agregada. Máximo 5 comunas')
    expect(screen.getByRole('option', { name: 'Santiago' })).toHaveAttribute('aria-disabled', 'true')

    await user.keyboard('{Escape}')
    expect(input).toHaveAttribute('aria-expanded', 'false')
    await user.click(screen.getByRole('button', { name: 'Quitar Macul' }))
    expect(chips()).toEqual(['La Florida', 'Las Condes', 'Ñuñoa', 'Maipú'])
    expect(input).toHaveFocus()
  })

  it('AC5: los controles propios tienen foco visible con el anillo del tema y objetivo 44 px', async () => {
    render(<PizarraHarness initial={['nunoa']} />)
    await findReadyCombobox(LABEL)
    const remove = screen.getByRole('button', { name: 'Quitar Ñuñoa' })
    expect(remove).toHaveClass('h-11', 'w-11', 'focus-visible:outline-ring')
  })

  it('catálogo caído: alerta y Reintentar con estilo Pizarra', async () => {
    vi.mocked(getComunas).mockRejectedValueOnce(new Error('red'))
    render(<PizarraHarness />)
    const retry = await screen.findByRole('button', { name: 'Reintentar' })
    expect(retry).toHaveClass('bg-primary', 'text-primary-foreground')
    expect(legacyOffenders(document.querySelector('[data-variant="pizarra"]') as Element)).toEqual([])
  })
})

describe('ComunaSelect (selección única)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(getComunas).mockResolvedValue(COMUNAS_FIXTURE)
    vi.mocked(getCachedComunas).mockReturnValue(null)
  })

  function SelectHarness({ onChangeSpy }: { onChangeSpy: (id: string) => void }) {
    const [value, setValue] = useState('')
    return (
      <ComunaSelect
        id="comunaId"
        label="Comuna"
        value={value}
        onChange={(id) => {
          onChangeSpy(id)
          setValue(id)
        }}
      />
    )
  }

  it('elegir otra comuna reemplaza la actual, cierra la lista y no muestra contador', async () => {
    const user = userEvent.setup()
    const onChangeSpy = vi.fn()
    render(<SelectHarness onChangeSpy={onChangeSpy} />)
    const input = await findReadyCombobox('Comuna')
    expect(screen.queryByText('0/5')).not.toBeInTheDocument()

    await user.type(input, 'nunoa{Enter}')
    expect(onChangeSpy).toHaveBeenLastCalledWith('nunoa')
    expect(input).toHaveAttribute('aria-expanded', 'false')
    expect(within(screen.getByRole('list', { name: 'Comuna elegida' })).getByText('Ñuñoa')).toBeInTheDocument()

    await user.type(input, 'macul{Enter}')
    expect(onChangeSpy).toHaveBeenLastCalledWith('macul')
    expect(screen.getByRole('list', { name: 'Comuna elegida' })).toHaveTextContent('Macul')
    expect(screen.getByRole('list', { name: 'Comuna elegida' })).not.toHaveTextContent('Ñuñoa')
    expect(screen.getByRole('listbox', { hidden: true })).not.toHaveAttribute('aria-multiselectable')

    await user.click(screen.getByRole('button', { name: 'Quitar Macul' }))
    await waitFor(() => expect(onChangeSpy).toHaveBeenLastCalledWith(''))
  })

  it('elegir otra vez la comuna actual la mantiene y cierra la lista', async () => {
    const user = userEvent.setup()
    const onChangeSpy = vi.fn()
    render(<SelectHarness onChangeSpy={onChangeSpy} />)
    const input = await findReadyCombobox('Comuna')
    await user.type(input, 'macul{Enter}')
    await user.click(input)
    await user.click(screen.getByRole('option', { name: 'Macul' }))
    expect(onChangeSpy).toHaveBeenLastCalledWith('macul')
    expect(input).toHaveAttribute('aria-expanded', 'false')
    expect(screen.getByRole('list', { name: 'Comuna elegida' })).toHaveTextContent('Macul')
  })
})
