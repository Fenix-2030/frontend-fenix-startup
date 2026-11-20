import { act, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { installHarness, stubMatchMedia } from '../../test/pizarra-harness'
import type { Geometry } from '../../test/pizarra-harness'
import { HeroPizarra } from './HeroPizarra'
import { STOPS } from './engine'

const SCENE_HEADINGS = [
  'Arma tu equipo. Consigue partido.',
  'Rivales que juegan en tus mismas comunas.',
  'Tú propones día, hora y cancha. El otro capitán acepta.',
  'Confirmado. Ahora solo falta jugar.',
]
const B1_COPY = 'Nada de cruzar Santiago: ves equipos que juegan en tus comunas y cuántas comparten contigo.'

function renderHero() {
  return render(
    <MemoryRouter>
      <HeroPizarra />
    </MemoryRouter>,
  )
}

function events(name: string) {
  return (window.dataLayer ?? []).filter((e) => !('length' in e) && (e as Record<string, unknown>).event === name) as Record<
    string,
    unknown
  >[]
}

function finalCtaRow(container: HTMLElement) {
  return container.querySelector('[data-fx="late"] [data-fx="ctas"]') as HTMLElement
}

beforeEach(() => {
  window.dataLayer = []
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('Hero "Pizarra" · versión animada (SCRUM-67)', () => {
  let geo: Geometry
  let h: ReturnType<typeof installHarness>

  beforeEach(() => {
    geo = { W: 1280, H: 800, p: 0 }
    h = installHarness(geo)
  })

  it('monta el recorrido y deja los textos de las 4 escenas accesibles y en orden (B3)', () => {
    const { container } = renderHero()
    expect(container.querySelector('[data-fx="track"]')).not.toBeNull()
    expect(screen.getAllByRole('heading').map((el) => el.textContent)).toEqual(SCENE_HEADINGS)
    expect(screen.getByRole('heading', { level: 1 })).toHaveAccessibleName(SCENE_HEADINGS[0])
    expect(screen.getByText(B1_COPY)).toBeInTheDocument()
    expect(screen.queryByText(/fecha libre/)).not.toBeInTheDocument()

    act(() => h.step(5))
    // Las escenas ocultas se apagan con opacidad, nunca con visibility:hidden.
    for (const cap of container.querySelectorAll<HTMLElement>('[data-fx="cap"]')) {
      expect(cap.style.visibility).not.toBe('hidden')
    }
    expect(container.querySelector<HTMLElement>('[data-s="2"][data-fx="cap"]')?.style.pointerEvents).toBe('none')
  })

  it('la ilustración, la pelota y la estela son decorativas para lectores de pantalla (B3)', () => {
    const { container } = renderHero()
    expect(container.querySelector('[data-fx="area"]')).toHaveAttribute('aria-hidden', 'true')
    expect(container.querySelector('[data-fx="ball"]')?.closest('[aria-hidden="true"]')).not.toBeNull()
    expect(container.querySelector('[data-fx="trail"]')?.closest('[aria-hidden="true"]')).not.toBeNull()
    expect(container.querySelector('[data-fx="slot"]')).not.toHaveAttribute('aria-label')
    expect(screen.queryByLabelText(/Cupo libre/)).not.toBeInTheDocument()
    // Nada de la ilustración queda expuesto como texto accesible.
    expect(screen.getByText('CONFIRMADO ✓').closest('[aria-hidden="true"]')).not.toBeNull()
    expect(screen.getByText('Aceptó el partido ✓').closest('[aria-hidden="true"]')).not.toBeNull()
  })

  it('SCRUM-67: al llegar a una escena, su texto recibe puntero con "auto" explícito (los CTA finales responden al clic)', () => {
    const { container } = renderHero()
    const cap = (s: number) => container.querySelector<HTMLElement>(`[data-s="${s}"][data-fx="cap"]`) as HTMLElement
    act(() => h.step(5))
    // En p = 0 las escenas 2–4 están apagadas.
    expect(cap(3).style.pointerEvents).toBe('none')

    act(() => {
      h.scroll(1)
      h.step(80)
    })
    // El CSS deja sin puntero a las escenas 2–4 (`.pz--motion .pz-cap:not(:first-child)`), así que
    // el motor debe escribir 'auto'. Con '' (el bug) se borra el estilo en línea y manda la regla CSS.
    expect(cap(3).style.pointerEvents).toBe('auto')
    expect(cap(0).style.pointerEvents).toBe('none')

    act(() => {
      h.scroll(0.5)
      h.step(80)
    })
    expect(cap(3).style.pointerEvents).toBe('none')
  })

  it('los CTA finales no reciben foco mientras no se ven y sí al llegar al final (B4)', () => {
    const { container } = renderHero()
    const late = finalCtaRow(container)
    const intro = container.querySelector('[data-s="0"] [data-fx="ctas"]') as HTMLElement
    expect(late).toHaveAttribute('inert')
    expect(intro).not.toHaveAttribute('inert')

    // p ≈ .8: el título final ya se ve pero los CTA siguen invisibles → inert.
    act(() => {
      h.scroll(0.8)
      h.step(80)
    })
    expect(late).toHaveAttribute('inert')
    expect(intro).toHaveAttribute('inert')

    act(() => {
      h.scroll(1)
      h.step(80)
    })
    expect(late).not.toHaveAttribute('inert')
    expect(Number(container.querySelector<HTMLElement>('[data-fx="late"]')?.style.opacity)).toBeGreaterThan(0.5)

    act(() => {
      h.scroll(0)
      h.step(80)
    })
    expect(late).toHaveAttribute('inert')
    expect(intro).not.toHaveAttribute('inert')
  })

  it('desktop: "Crear cuenta" en la cabecera solo mientras no se ve ningún CTA de escena (SCRUM-84 AC-5)', () => {
    const { container } = renderHero()
    const head = container.querySelector('[data-fx="head-cta"]') as HTMLElement
    // Arranca apagado: en p = 0 están a la vista los CTA de la escena 1.
    expect(head).toHaveAttribute('data-off')
    expect(head).toHaveAttribute('inert')
    act(() => h.step(5))
    expect(head).toHaveAttribute('data-off')

    for (const p of [0.25, 0.5, 0.85]) {
      act(() => {
        h.scroll(p)
        h.step(80)
      })
      expect(head).not.toHaveAttribute('data-off')
      expect(head).not.toHaveAttribute('inert')
    }

    // Al final vuelven los CTA de la escena 4: la cabecera se apaga (un solo azul por pantalla).
    act(() => {
      h.scroll(1)
      h.step(80)
    })
    expect(head).toHaveAttribute('data-off')
    expect(head).toHaveAttribute('inert')
  })

  it('en compacto (< 760 px) la cabecera nunca muestra "Crear cuenta": ya está la barra fija (SCRUM-84)', () => {
    geo.W = 390
    geo.H = 844
    const { container } = renderHero()
    const head = container.querySelector('[data-fx="head-cta"]') as HTMLElement
    for (const p of [0, 0.5, 1]) {
      act(() => {
        h.scroll(p)
        h.step(80)
      })
      expect(head).toHaveAttribute('data-off')
      expect(head).toHaveAttribute('inert')
    }
  })

  it('"Saltar intro" se apaga al final del recorrido (SCRUM-84 AC-2)', () => {
    const { container } = renderHero()
    const skips = Array.from(container.querySelectorAll<HTMLElement>('[data-fx="skip"]'))
    expect(skips).toHaveLength(2) // cabecera y barra fija
    act(() => {
      h.scroll(0.6)
      h.step(80)
    })
    for (const el of skips) expect(el).not.toHaveAttribute('data-off')
    act(() => {
      h.scroll(0.95)
      h.step(80)
    })
    for (const el of skips) {
      expect(el).toHaveAttribute('data-off')
      expect(el).toHaveAttribute('inert')
    }
    act(() => {
      h.scroll(0.3)
      h.step(80)
    })
    for (const el of skips) expect(el).not.toHaveAttribute('data-off')
  })

  it('los CTA llevan a registro y login; "Saltar intro" va al cierre (#empezar)', () => {
    renderHero()
    const crear = screen.getAllByRole('link', { name: 'Crear cuenta' })
    expect(crear).toHaveLength(4) // inicio, final, barra fija mobile y cabecera desktop (SCRUM-84)
    for (const link of crear) expect(link).toHaveAttribute('href', '/registro')
    const login = screen.getAllByRole('link', { name: 'Ya tengo cuenta' })
    expect(login).toHaveLength(2)
    for (const link of login) expect(link).toHaveAttribute('href', '/login')
    for (const link of screen.getAllByRole('link', { name: 'Saltar intro' })) expect(link).toHaveAttribute('href', '#empezar')
    expect(screen.queryByRole('link', { name: /#crear-cuenta|#ingresar/ })).toBeNull()
  })

  it('mide el clic en cada CTA con su ubicación', async () => {
    const user = userEvent.setup()
    renderHero()
    const [inicio] = screen.getAllByRole('link', { name: 'Crear cuenta' })
    inicio.addEventListener('click', (e) => e.preventDefault())
    await user.click(inicio)
    const [login] = screen.getAllByRole('link', { name: 'Ya tengo cuenta' })
    login.addEventListener('click', (e) => e.preventDefault())
    await user.click(login)
    expect(events('cta_crear_cuenta')).toEqual([{ event: 'cta_crear_cuenta', location: 'hero', placement: 'barra' }])
    expect(events('cta_login')).toEqual([{ event: 'cta_login', location: 'hero', placement: 'inicio' }])
  })

  it('mide la profundidad del recorrido una vez por umbral (25/50/75/100)', () => {
    renderHero()
    for (const p of [0.1, 0.3, 0.55, 0.8, 1, 0.2, 1]) {
      act(() => {
        h.scroll(p)
        h.step(3)
      })
    }
    expect(events('hero_scroll').map((e) => e.percent)).toEqual([25, 50, 75, 100])
    // SCRUM-87 · contrato: un solo evento `hero_scroll` con `percent`; nada de `hero_scroll_25` y similares.
    expect(events('hero_scroll')).toEqual(
      [25, 50, 75, 100].map((percent) => ({ event: 'hero_scroll', percent })),
    )
    const names = (window.dataLayer ?? []).map((e) => (e as Record<string, unknown>).event)
    expect(names.filter((n) => typeof n === 'string' && /^hero_scroll_/.test(n))).toEqual([])
  })

  it('el selector de deporte refleja el deporte activo', async () => {
    const user = userEvent.setup()
    renderHero()
    const group = screen.getByRole('group', { name: 'Deporte' })
    const futbol = within(group).getByRole('button', { name: 'Fútbol' })
    const basket = within(group).getByRole('button', { name: 'Básquet' })
    expect(futbol).toHaveAttribute('aria-pressed', 'true')
    expect(basket).toHaveAccessibleDescription('Cambia la ilustración')
    await user.click(basket)
    expect(basket).toHaveAttribute('aria-pressed', 'true')
    expect(futbol).toHaveAttribute('aria-pressed', 'false')
    act(() => h.step(30))
    expect(document.querySelector<HTMLElement>('[data-fx="ball-basket"]')?.style.display).toBe('block')
  })

  it('la navegación de escenas marca la actual y salta a la parada de cada escena', () => {
    const scrollTo = vi.fn()
    vi.stubGlobal('scrollTo', scrollTo)
    renderHero()
    const nav = screen.getByRole('navigation', { name: 'Escenas' })
    const buttons = within(nav).getAllByRole('button')
    expect(buttons.map((b) => b.textContent)).toEqual(['01 Equipo', '02 Rival', '03 Partido', '04 Confirmado'])
    act(() => {
      h.scroll(0.6)
      h.step(80)
    })
    expect(buttons[2]).toHaveAttribute('aria-current', 'step')
    expect(buttons[0]).not.toHaveAttribute('aria-current')
    fireEvent.click(buttons[1])
    const total = geo.H * 4 - geo.H
    expect(scrollTo).toHaveBeenCalledWith({ top: -0.6 * total + STOPS[1] * total, behavior: 'smooth' })
  })
})

describe('Hero "Pizarra" · versión estática', () => {
  it('con "reducir movimiento" no monta el recorrido y muestra las 4 escenas', () => {
    stubMatchMedia('prefers-reduced-motion')
    const raf = vi.spyOn(window, 'requestAnimationFrame')
    const { container } = renderHero()
    expect(container.querySelector('[data-fx="track"]')).toBeNull()
    expect(raf).not.toHaveBeenCalled()
    // SCRUM-204 (AC-5): la versión estática no lleva el mapa de comunas (queda igual que antes).
    expect(container.querySelector('[data-fx="geo"], [data-fx="shape"], .pz-geo')).toBeNull()
    expect(screen.getAllByRole('heading').map((el) => el.textContent)).toEqual(SCENE_HEADINGS)
    expect(screen.getByText(B1_COPY)).toBeInTheDocument()
    expect(screen.queryByText(/fecha libre/)).not.toBeInTheDocument()
    expect(screen.queryByRole('group', { name: 'Deporte' })).toBeNull()
    for (const link of screen.getAllByRole('link', { name: 'Crear cuenta' })) expect(link).toHaveAttribute('href', '/registro')
    for (const link of screen.getAllByRole('link', { name: 'Ya tengo cuenta' })) expect(link).toHaveAttribute('href', '/login')
    const rivals = screen.getByRole('list', { name: 'Rivales de ejemplo' })
    expect(within(rivals).getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      'Deportivo Ñuñoa2 comunas en común',
      'Los Tigres de La Florida1 comuna en común',
      'Peñalolén United1 comuna en común',
    ])
  })

  it('SCRUM-86 (AC-3): en la cancha estática ninguna ficha toca el "vs" ni otra ficha, y todas quedan dentro', () => {
    stubMatchMedia('prefers-reduced-motion')
    const { container } = renderHero()
    // Geometría en unidades del ancho de la cancha (aspect-ratio 5/3), desde los estilos en línea.
    // Sin ancho en línea se usan los del CSS anterior (13 % y 17 %).
    const RATIO = 3 / 5
    const circle = (el: HTMLElement, fallbackW: number) => ({
      id: el.textContent,
      x: parseFloat(el.style.left || '50'),
      y: parseFloat(el.style.top || '50') * RATIO,
      r: parseFloat(el.style.width || String(fallbackW)) / 2,
    })
    const vs = circle(container.querySelector('.pz-scourt__vs') as HTMLElement, 17)
    const chips = Array.from(container.querySelectorAll<HTMLElement>('.pz-scourt__chip')).map((el) => circle(el, 13))
    expect(chips.map((c) => c.id).sort()).toEqual(['CR', 'JP', 'MV', 'SA', 'TF'])
    const gap = (a: typeof vs, b: typeof vs) => Math.hypot(a.x - b.x, a.y - b.y) - a.r - b.r
    // ≥ 2 % del ancho de separación: más que el anillo de 3 px del capitán aun a 320 px.
    for (const c of chips) {
      expect(gap(c, vs), `${c.id} vs "vs"`).toBeGreaterThanOrEqual(2)
      expect(c.x - c.r, `${c.id} izq`).toBeGreaterThanOrEqual(0)
      expect(c.x + c.r, `${c.id} der`).toBeLessThanOrEqual(50)
      expect(c.y - c.r, `${c.id} arriba`).toBeGreaterThanOrEqual(0)
      expect(c.y + c.r, `${c.id} abajo`).toBeLessThanOrEqual(100 * RATIO)
    }
    for (let i = 0; i < chips.length; i++)
      for (let j = i + 1; j < chips.length; j++) expect(gap(chips[i], chips[j]), `${chips[i].id}-${chips[j].id}`).toBeGreaterThanOrEqual(2)
  })

  it('mide clics y profundidad también en la versión estática', async () => {
    stubMatchMedia('prefers-reduced-motion')
    const user = userEvent.setup()
    renderHero()
    // El doble de IntersectionObserver de los tests da todas las secciones por vistas.
    expect(events('hero_scroll').map((e) => e.percent)).toEqual([25, 50, 75, 100])
    const finalCta = screen.getAllByRole('link', { name: 'Crear cuenta' })[1]
    finalCta.addEventListener('click', (e) => e.preventDefault())
    await user.click(finalCta)
    expect(events('cta_crear_cuenta')).toEqual([{ event: 'cta_crear_cuenta', location: 'hero', placement: 'final' }])
  })

  it('en pantallas de poca altura (teléfono horizontal) usa la versión estática (A3)', () => {
    stubMatchMedia('max-height')
    const { container } = renderHero()
    expect(container.querySelector('.pz--static')).not.toBeNull()
  })

  it('SCRUM-98 (AC-3): con ?reduced=1 usa la versión estática aunque el sistema no pida reducir movimiento', () => {
    installHarness({ W: 1280, H: 800, p: 0 })
    stubMatchMedia()
    const raf = vi.spyOn(window, 'requestAnimationFrame')
    const { container } = render(
      <MemoryRouter initialEntries={['/?reduced=1']}>
        <HeroPizarra />
      </MemoryRouter>,
    )
    expect(container.querySelector('[data-fx="track"]')).toBeNull()
    expect(container.querySelector('.pz--static')).not.toBeNull()
    expect(raf).not.toHaveBeenCalled()
    expect(screen.getAllByRole('heading').map((el) => el.textContent)).toEqual(SCENE_HEADINGS)
  })

  it('SCRUM-98 (AC-3): otro valor de "reduced" no fuerza nada (se monta el recorrido)', () => {
    installHarness({ W: 1280, H: 800, p: 0 })
    stubMatchMedia()
    for (const q of ['?reduced=0', '?reduced=true', '?reduced']) {
      const { container, unmount } = render(
        <MemoryRouter initialEntries={[`/${q}`]}>
          <HeroPizarra />
        </MemoryRouter>,
      )
      expect(container.querySelector('[data-fx="track"]'), q).not.toBeNull()
      unmount()
    }
  })

  it('reacciona en vivo al cambio de preferencia', () => {
    installHarness({ W: 1280, H: 800, p: 0 })
    const mm = stubMatchMedia()
    const { container } = renderHero()
    expect(container.querySelector('[data-fx="track"]')).not.toBeNull()
    act(() => mm.set('prefers-reduced-motion'))
    expect(container.querySelector('[data-fx="track"]')).toBeNull()
    expect(container.querySelector('.pz--static')).not.toBeNull()
  })
})

describe('Hero "Pizarra" · versión estática sin IntersectionObserver', () => {
  it('no mide profundidad si el navegador no tiene IntersectionObserver, y no falla', () => {
    stubMatchMedia('prefers-reduced-motion')
    vi.stubGlobal('IntersectionObserver', undefined)
    renderHero()
    expect(events('hero_scroll')).toEqual([])
    expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument()
  })
})
