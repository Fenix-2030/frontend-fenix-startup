import { act, render } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { installHarness, stubMatchMedia } from '../../test/pizarra-harness'
import type { Geometry } from '../../test/pizarra-harness'
import { PizarraMotion } from './PizarraMotion'
import { ART_MIN_H, capState, ctaOpacity, FORMS, lateOpacity, linesFor, liveScene, MAGNET_MAX, mount, sceneAt, STOPS, WINDOWS } from './engine'

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function renderMotion(geo: Geometry) {
  const h = installHarness(geo)
  const onProgress = vi.fn()
  const view = render(
    <MemoryRouter>
      <PizarraMotion onProgress={onProgress} />
    </MemoryRouter>,
  )
  const fx = (name: string) => view.container.querySelector<HTMLElement>(`[data-fx="${name}"]`) as HTMLElement
  const fxAll = (name: string) => Array.from(view.container.querySelectorAll<HTMLElement>(`[data-fx="${name}"]`))
  return { ...view, h, fx, fxAll, onProgress }
}

const pointer = (type: string, init: PointerEventInit) => window.dispatchEvent(new PointerEvent(type, init))

describe('motor Pizarra · funciones puras', () => {
  it('ventanas, paradas y escenas según el SPEC (con M6)', () => {
    expect(WINDOWS).toHaveLength(4)
    expect(STOPS).toEqual([0, 0.495, 0.79, 1])
    expect([0, 0.21, 0.3, 0.6, 0.9].map(sceneAt)).toEqual([0, 0, 1, 2, 3])
    // M6: la parada de "Partido" cae ya con la escena terminada (detalles completos).
    expect(STOPS.map(sceneAt)).toEqual([0, 1, 3, 3])
  })

  it('el texto de una escena entra y sale con opacidad', () => {
    expect(capState(0, 0).opacity).toBe(1)
    expect(capState(0, 0.5).opacity).toBe(0)
    expect(capState(1, 0.1).opacity).toBe(0)
    expect(capState(1, 0.35).opacity).toBe(1)
    expect(capState(3, 1).opacity).toBe(1)
    expect(lateOpacity(0.8)).toBe(0)
    expect(lateOpacity(1)).toBe(1)
  })

  it('genera las líneas de ambas canchas y 5 titulares por deporte', () => {
    expect(linesFor('futbol').length).toBeGreaterThan(5)
    expect(linesFor('basket').length).toBeGreaterThan(5)
    expect(FORMS.futbol).toHaveLength(5)
    expect(FORMS.basket).toHaveLength(5)
  })

  it('sin el marcado esperado no hace nada (y no falla)', () => {
    const handle = mount(document.createElement('div'))
    expect(() => {
      handle.setSport('basket')
      handle.layout()
      handle.destroy()
    }).not.toThrow()
  })
})

describe('motor Pizarra · cruce de escenas 1 → 2 (SCRUM-86 AC-1)', () => {
  // p de la transición, en pasos finos: la escena 1 se apaga en [.2, .235] y la 2 entra en [.205, .245].
  const CROSS = Array.from({ length: 81 }, (_, i) => +(0.2 + i * 0.0005).toFixed(4))

  it('una sola escena recibe el puntero: la que sale lo conserva mientras se ve (opacidad ≥ 0,5)', () => {
    for (const p of CROSS) {
      const live = liveScene(p)
      const op0 = capState(0, p).opacity
      if (op0 >= 0.5) expect(live, `p=${p}`).toBe(0)
      if (live !== null) expect(capState(live, p).opacity, `p=${p}`).toBeGreaterThanOrEqual(0.5)
    }
    // Hay un tramo con ambas escenas a ≥ 0,5: ahí estaba el defecto (la 2 queda encima en el grid).
    expect(CROSS.some((p) => capState(0, p).opacity >= 0.5 && capState(1, p).opacity >= 0.5)).toBe(true)
    expect(liveScene(0.24)).toBe(1)
    expect(liveScene(0)).toBe(0)
    expect(liveScene(1)).toBe(3)
  })

  it('SCRUM-105 AC-1/AC-2: fuera de su liveScene los CTA de la escena 1 tienen opacidad 0; dentro, ≥ 0,5', () => {
    const hiddenAt = CROSS.filter((p) => liveScene(p) !== 0)
    // El tramo del defecto (opacidad del texto entre 0 y 0,5 sin puntero) existe y queda cubierto.
    expect(hiddenAt.some((p) => capState(0, p).opacity > 0 && capState(0, p).opacity < 0.5)).toBe(true)
    for (const p of CROSS) {
      if (liveScene(p) === 0) expect(ctaOpacity(0, p), `p=${p}`).toBeGreaterThanOrEqual(0.5)
      else expect(ctaOpacity(0, p), `p=${p}`).toBe(0)
    }
    // Sin cambios fuera del cruce ni en la entrada de la escena final.
    expect(ctaOpacity(0, 0.1)).toBe(1)
    expect(ctaOpacity(3, 0.9)).toBe(capState(3, 0.9).opacity)
  })

  it('en el DOM: los CTA de la escena 1 son tocables si y solo si se ven, y la escena 2 no les roba el toque', () => {
    for (const W of [320, 1280]) {
      const geo = { W, H: W < 760 ? 640 : 800, p: 0 }
      const { h, fxAll, unmount } = renderMotion(geo)
      act(() => {
        h.scroll(CROSS[0])
        h.step(200)
      })
      const caps = fxAll('cap')
      const row = caps[0].querySelector<HTMLElement>('[data-fx="ctas"]') as HTMLElement
      // Pasos de 0,002: el progreso suavizado llega al valor exacto en < 20 frames (se ajusta a `raw`
      // bajo 1e-4). Menos frames por punto: el test debe caber holgado en el runner del CI.
      for (const p of CROSS.filter((_, i) => i % 4 === 0)) {
        act(() => {
          h.scroll(p)
          h.step(20)
        })
        const msg = `W=${W} p=${p}`
        const ops = caps.map((c) => Number(c.style.opacity))
        const live = caps.filter((c) => c.style.pointerEvents === 'auto')
        // Nunca dos escenas con puntero a la vez.
        expect(live.length, msg).toBeLessThanOrEqual(1)
        caps.forEach((c, i) => {
          if (c.style.pointerEvents === 'auto') expect(ops[i], msg).toBeGreaterThanOrEqual(0.5)
        })
        // SCRUM-105 (AC-1): opacidad efectiva del CTA = la del texto × la de su fila; 0 sin puntero.
        const eff = ops[0] * (row.style.opacity === '' ? 1 : Number(row.style.opacity))
        if (caps[0].style.pointerEvents !== 'auto') expect(eff, msg).toBe(0)
        else expect(eff, msg).toBeGreaterThanOrEqual(0.5)
        // CTA visible ⇔ su escena tiene el puntero ⇔ sin inert (coherente con B4).
        const visible = ops[0] >= 0.5
        expect(caps[0].style.pointerEvents === 'auto', msg).toBe(visible)
        expect(row.hasAttribute('inert'), msg).toBe(!visible)
        if (visible) expect(caps[1].style.pointerEvents, msg).toBe('none')
      }
      unmount()
      vi.unstubAllGlobals()
    }
  }, 20_000)
})

describe('motor Pizarra · escritorio', () => {
  it('anima la intro: las 8 fichas aterrizan y el contador llega a 8', () => {
    const { h, fx, fxAll } = renderMotion({ W: 1280, H: 800, p: 0 })
    act(() => h.step(150))
    expect(fx('count').textContent).toBe('8')
    expect(fxAll('chip').every((c) => c.style.opacity === '1')).toBe(true)
    expect(fx('area').style.width).not.toBe('')
    expect(fx('stage')).not.toHaveAttribute('data-compact')
  })

  it('recorre las 4 escenas: mapa, tarjetas, sello y avatares', () => {
    const geo = { W: 1280, H: 800, p: 0 }
    const { h, fx, fxAll, onProgress } = renderMotion(geo)
    act(() => h.step(20))
    act(() => {
      h.scroll(0.47)
      h.step(120)
    })
    expect(Number(fx('map').style.opacity)).toBeGreaterThan(0.9)
    expect(fx('field-vs').style.opacity).toBe('1')
    const pins = fxAll('pin')
    const dim = pins.find((p) => !p.hasAttribute('data-hl')) as HTMLElement
    // B2: se atenúa el punto; la tarjeta con el texto queda a opacidad 1.
    expect(dim.style.opacity).toBe('1')
    expect(Number(dim.querySelector<HTMLElement>('[data-fx="pin-dot"]')?.style.opacity)).toBeLessThan(0.5)
    expect(dim.querySelector<HTMLElement>('[data-fx="pin-label"]')?.style.opacity).toBe('')
    expect(Number(fx('ring').style.opacity)).toBeGreaterThan(0)
    // M2: el anillo late 3 veces y queda quieto.
    act(() => h.step(300))
    expect(fx('ring').style.opacity).toBe('0')

    act(() => {
      h.scroll(0.7)
      h.step(120)
    })
    expect(Number(fx('card-a').style.opacity)).toBe(1)
    expect(fx('ok').style.opacity).toBe('0')
    // El "vs" dibujado en la cancha ya se fue cuando entra el disco vs.
    expect(fx('field-vs').style.opacity).toBe('0')

    act(() => {
      h.scroll(1)
      h.step(30)
    })
    expect(fx('ok').style.opacity).toBe('1')
    expect(fx('done').style.opacity).toBe('1')
    expect(fx('stamp').style.opacity).toBe('1')
    expect(onProgress).toHaveBeenLastCalledWith(1)
  })

  it('la línea "Tú → rival" llega al pin destacado y este no se atenúa', () => {
    const { h, fx, fxAll } = renderMotion({ W: 1280, H: 800, p: 0 })
    act(() => h.step(20))
    act(() => {
      h.scroll(0.47)
      h.step(120)
    })
    const pins = fxAll('pin')
    const hl = pins.filter((p) => p.hasAttribute('data-hl'))
    expect(hl).toHaveLength(1)
    expect(hl[0].textContent).toContain('Deportivo Ñuñoa')
    // Que el destacado no sea el primer pin: sin el fix la línea iría a pins[0].
    expect(pins.indexOf(hl[0])).toBeGreaterThan(0)
    const pos = /translate3d\(([-\d.]+)px,([-\d.]+)px/.exec(hl[0].style.transform)
    expect(pos).not.toBeNull()
    const link = fx('link')
    expect(Number(link.getAttribute('x2'))).toBeCloseTo(Number(pos?.[1]), 3)
    expect(Number(link.getAttribute('y2'))).toBeCloseTo(Number(pos?.[2]), 3)
    const first = /translate3d\(([-\d.]+)px,([-\d.]+)px/.exec(pins[0].style.transform)
    expect([link.getAttribute('x2'), link.getAttribute('y2')]).not.toEqual([first?.[1], first?.[2]])
    // El destacado conserva su punto a opacidad plena y crece; los demás se atenúan.
    expect(hl[0].querySelector<HTMLElement>('[data-fx="pin-dot"]')?.style.opacity).toBe('')
    expect(hl[0].style.transform).toMatch(/scale\(1\.0[1-8]/)
    for (const p of pins.filter((x) => x !== hl[0])) {
      expect(Number(p.querySelector<HTMLElement>('[data-fx="pin-dot"]')?.style.opacity)).toBeLessThan(0.5)
    }
  })

  it('el puntero mueve la malla y los imanes (≤ 6 px) sin ocultar el cursor (A1)', () => {
    const { h, fx, fxAll, container } = renderMotion({ W: 1280, H: 800, p: 0 })
    act(() => h.step(130))
    const paths = () => Array.from(container.querySelectorAll('[data-fx="svg"] path')).map((p) => p.getAttribute('d'))
    const flat = paths()
    act(() => {
      pointer('pointermove', { clientX: 900, clientY: 360, pointerType: 'mouse' })
      h.step(40)
    })
    expect(paths()).not.toEqual(flat)
    expect(fx('ball').style.opacity).not.toBe('0')
    act(() => {
      // Sobre el CTA (jsdom no mide: su rect es 0×0 en el origen del stage).
      pointer('pointermove', { clientX: 10, clientY: 10, pointerType: 'mouse' })
      h.step(60)
    })
    for (const m of fxAll('magnet')) {
      const match = /translate3d\(([-\d.]+)px, ?([-\d.]+)px/.exec(m.style.transform)
      if (match) {
        expect(Math.abs(Number(match[1]))).toBeLessThanOrEqual(MAGNET_MAX)
        expect(Math.abs(Number(match[2]))).toBeLessThanOrEqual(MAGNET_MAX)
      }
    }
    expect(container.querySelector('.pz')?.getAttribute('style') ?? '').not.toContain('cursor')
    act(() => {
      document.documentElement.dispatchEvent(new MouseEvent('mouseleave'))
      h.step(60)
    })
    expect(Number(fx('ball').style.opacity)).toBeLessThan(0.1)
  })

  it('sin pedir permiso, usa la inclinación si el navegador la entrega (A2)', () => {
    const request = vi.fn()
    vi.stubGlobal('DeviceOrientationEvent', Object.assign(function () {}, { requestPermission: request }))
    const { h, container } = renderMotion({ W: 1280, H: 800, p: 0 })
    act(() => h.step(130))
    const paths = () => Array.from(container.querySelectorAll('[data-fx="svg"] path')).map((p) => p.getAttribute('d'))
    const before = paths()
    act(() => {
      window.dispatchEvent(new Event('touchend'))
      window.dispatchEvent(Object.assign(new Event('deviceorientation'), { gamma: 25, beta: 70 }))
      window.dispatchEvent(Object.assign(new Event('deviceorientation'), { gamma: null, beta: null }))
      h.step(60)
    })
    expect(request).not.toHaveBeenCalled()
    expect(paths()).not.toEqual(before)
  })

  it('en touch la malla sigue al dedo y no aparece la pelota', () => {
    stubMatchMedia('pointer: coarse')
    const { h, fx } = renderMotion({ W: 1280, H: 800, p: 0 })
    act(() => {
      pointer('pointerdown', { clientX: 800, clientY: 300, pointerType: 'touch' })
      pointer('pointermove', { clientX: 820, clientY: 320, pointerType: 'touch' })
      h.step(30)
    })
    expect(fx('ball').style.opacity).toBe('0')
  })

  it('duerme el loop cuando nada cambia y despierta con el scroll (M1)', () => {
    const geo = { W: 1280, H: 800, p: 0 }
    const { h } = renderMotion(geo)
    act(() => h.step(600))
    expect(h.pending()).toBe(0)
    act(() => h.scroll(0.2))
    expect(h.pending()).toBe(1)
  })

  it('con la pestaña oculta no agenda frames y al volver se reanuda', () => {
    const { h } = renderMotion({ W: 1280, H: 800, p: 0 })
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
    act(() => h.step(2))
    expect(h.pending()).toBe(0)
    hidden.mockReturnValue(false)
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    expect(h.pending()).toBe(1)
  })

  it('al desmontar deja de escuchar eventos y quita sus líneas', () => {
    const { h, unmount, container } = renderMotion({ W: 1280, H: 800, p: 0 })
    const removed = vi.spyOn(window, 'removeEventListener')
    unmount()
    expect(removed.mock.calls.map((c) => c[0])).toEqual(expect.arrayContaining(['pointermove', 'scroll', 'deviceorientation']))
    expect(container.querySelector('[data-fx="svg"] g')).toBeNull()
    act(() => h.step(2))
  })
})

describe('motor Pizarra · mobile (A3/A4)', () => {
  it('bajo 760 px usa el modo compacto: barra fija, mapa simplificado y rivales en lista', () => {
    const geo = { W: 390, H: 844, p: 0 }
    const { h, fx, fxAll } = renderMotion(geo)
    expect(fx('stage')).toHaveAttribute('data-compact')
    expect(fx('dock')).toBeInTheDocument()
    const tiles = fxAll('tile')
    expect(tiles.filter((t) => !t.hasAttribute('data-far'))).toHaveLength(9)
    act(() => {
      h.scroll(0.47)
      h.step(120)
    })
    for (const t of tiles.filter((x) => !x.hasAttribute('data-far'))) {
      expect(parseInt(t.style.fontSize, 10)).toBeGreaterThanOrEqual(12)
    }
    expect(fxAll('rival').every((r) => r.style.opacity === '1')).toBe(true)
  })

  it('con poca altura simplifica la ilustración', () => {
    const { fx } = renderMotion({ W: 320, H: 560, p: 0 })
    expect(fx('stage')).toHaveAttribute('data-tight')
  })

  // SCRUM-98 (AC-2): el área se forzaba a 160 px aunque no cupiera y la banca pisaba el nav.
  // En el harness el texto termina en y=356, el área arranca en 368 y nav/barra miden 0 (jsdom).
  it('SCRUM-98 (AC-2): el área nunca pasa del espacio sobre el nav; si no cabe la ilustración, se oculta', () => {
    for (const H of [480, 520, 560, 640, 844]) {
      const { fx, unmount } = renderMotion({ W: 320, H, p: 0 })
      const area = fx('area')
      const room = H - 368 - 8
      if (room >= ART_MIN_H) {
        expect(fx('stage'), `H=${H}`).not.toHaveAttribute('data-noart')
        expect(parseFloat(area.style.top) + parseFloat(area.style.height), `H=${H}`).toBeLessThanOrEqual(H - 8)
      } else {
        expect(fx('stage'), `H=${H}`).toHaveAttribute('data-noart')
      }
      unmount()
    }
  })

  it('SCRUM-98 (AC-1): si el texto no cabe sobre el nav, lo recorta por niveles y lo restablece al haber alto', () => {
    // Texto fijo hasta y=356 (harness): con 340 px de stage no cabe ni recortado → nivel 2.
    const geo = { W: 320, H: 340, p: 0 }
    const { fx, h } = renderMotion(geo)
    expect(fx('stage').dataset.squeeze).toBe('2')
    // El texto sigue en el DOM (solo se oculta a la vista por CSS: B3).
    expect(fx('text').querySelectorAll('.pz-eyebrow, .pz-body')).toHaveLength(8)
    // El banner se cierra → el stage recupera el alto → sin recorte en el siguiente layout.
    geo.H = 844
    act(() => {
      window.dispatchEvent(new Event('resize'))
      h.step(2)
    })
    expect(fx('stage')).not.toHaveAttribute('data-squeeze')
  })

  it('SCRUM-98 (AC-1): con alto suficiente, o fuera de compacto, no recorta el texto', () => {
    for (const geo of [
      { W: 320, H: 640, p: 0 },
      { W: 1280, H: 300, p: 0 },
    ]) {
      const { fx, unmount } = renderMotion(geo)
      expect(fx('stage'), `${geo.W}x${geo.H}`).not.toHaveAttribute('data-squeeze')
      unmount()
    }
  })

  it('SCRUM-98 (AC-2): fuera de compacto nunca oculta la ilustración', () => {
    const { fx } = renderMotion({ W: 1280, H: 520, p: 0 })
    expect(fx('stage')).not.toHaveAttribute('data-noart')
  })

})

describe('motor Pizarra · robustez', () => {
  function minimalRoot() {
    const root = document.createElement('div')
    root.innerHTML =
      '<div data-fx="track"><div data-fx="stage"><div data-fx="text"></div><div data-fx="area"><div data-fx="field"><svg data-fx="svg"></svg></div></div></div></div>'
    document.body.appendChild(root)
    return root
  }

  it('funciona con un marcado mínimo (sin mapa, tarjetas ni pelota)', () => {
    const geo = { W: 1280, H: 800, p: 0 }
    const h = installHarness(geo)
    const root = minimalRoot()
    const engine = mount(root, { sport: 'basket', mesh: 0 })
    expect(() => {
      for (const p of [0.3, 0.6, 0.9, 1]) {
        h.scroll(p)
        h.step(20)
      }
      engine.setSport('futbol')
      engine.setSport('futbol')
      engine.layout()
      h.step(5)
    }).not.toThrow()
    expect(root.querySelectorAll('[data-fx="svg"] g')).toHaveLength(2)
    engine.destroy()
    engine.layout()
    h.step(2)
    root.remove()
  })

  it('antes de que el track llegue arriba, el stage acompaña al track', () => {
    const { h, fx } = renderMotion({ W: 1280, H: 800, p: -0.1 })
    act(() => h.step(10))
    expect(fx('cap').style.opacity).toBe('1')
  })

  it('el imán acerca la cara del CTA, como máximo 6 px, solo con el CTA visible', () => {
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) {
      return this.classList.contains('pz-cta') ? 150 : 0
    })
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
      return this.classList.contains('pz-cta') ? 52 : 0
    })
    const { h, fxAll } = renderMotion({ W: 1280, H: 800, p: 0 })
    act(() => {
      pointer('pointermove', { clientX: 140, clientY: 60, pointerType: 'mouse' })
      h.step(60)
    })
    const intro = fxAll('magnet').filter((m) => !m.closest('[data-fx="late"]'))
    const moved = intro.map((m) => /translate3d\(([-\d.]+)px, ?([-\d.]+)px/.exec(m.style.transform)?.slice(1).map(Number) ?? [0, 0])
    expect(moved.some(([x, y]) => x > 5 && y > 5)).toBe(true)
    for (const [x, y] of moved) {
      expect(Math.abs(x)).toBeLessThanOrEqual(MAGNET_MAX)
      expect(Math.abs(y)).toBeLessThanOrEqual(MAGNET_MAX)
    }
    // Los CTA finales (invisibles) no se mueven.
    for (const m of fxAll('magnet').filter((x) => x.closest('[data-fx="late"]'))) {
      expect(m.style.transform).toBe('translate3d(0px,0px,0)')
    }
  })

  it('el imán no actúa con el puntero lejos del CTA (fuera del radio de 46 px)', () => {
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) {
      return this.classList.contains('pz-cta') ? 150 : 0
    })
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
      return this.classList.contains('pz-cta') ? 52 : 0
    })
    const { h, fxAll } = renderMotion({ W: 1280, H: 800, p: 0 })
    act(() => {
      pointer('pointermove', { clientX: 1200, clientY: 760, pointerType: 'mouse' })
      h.step(60)
    })
    for (const m of fxAll('magnet')) expect(m.style.transform).toBe('translate3d(0px,0px,0)')
  })

  it('usa ResizeObserver si existe y pausa fuera de la vista (IntersectionObserver)', () => {
    const observed: Element[] = []
    let ioCallback: IntersectionObserverCallback = () => {}
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe(el: Element) {
          observed.push(el)
        }
        disconnect() {}
      },
    )
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(cb: IntersectionObserverCallback) {
          ioCallback = cb
        }
        observe() {}
        disconnect() {}
      },
    )
    const { h, fx } = renderMotion({ W: 1280, H: 800, p: 0 })
    expect(observed).toContain(fx('stage'))
    act(() => {
      ioCallback([{ isIntersecting: false } as IntersectionObserverEntry], {} as IntersectionObserver)
      h.step(1)
    })
    expect(h.pending()).toBe(0)
    act(() => h.scroll(0.3))
    expect(h.pending()).toBe(0)
    act(() => ioCallback([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver))
    expect(h.pending()).toBe(1)
  })
})

describe('motor Pizarra · entrada de escena sin CTA visible fuera de su liveScene (SCRUM-154)', () => {
  it('AC-1: en 2001 puntos de p ∈ [0, 1] ningún CTA tiene opacidad > 0 si su escena no es liveScene', () => {
    const points = Array.from({ length: 2001 }, (_, i) => i / 2000)
    const offenders: string[] = []
    for (const p of points) {
      const live = liveScene(p)
      for (let s = 0; s < WINDOWS.length; s++) {
        if (s !== live && ctaOpacity(s, p) > 0) offenders.push(`s=${s} p=${p}`)
      }
    }
    expect(offenders).toEqual([])
    // Dentro de su liveScene el CTA conserva la opacidad del texto (sin cambios).
    for (const p of points) {
      const live = liveScene(p)
      if (live !== null) expect(ctaOpacity(live, p), `p=${p}`).toBe(capState(live, p).opacity)
    }
  })

  // Cruces del ticket: 1→2 (p ≈ 0,205–0,22) y 3→4 (p ≈ 0,756–0,758), con margen a ambos lados.
  const CROSSINGS = [
    { from: 0, to: 1, ps: Array.from({ length: 31 }, (_, i) => +(0.2 + i * 0.001).toFixed(4)) },
    { from: 2, to: 3, ps: Array.from({ length: 31 }, (_, i) => +(0.745 + i * 0.001).toFixed(4)) },
  ]

  it('AC-2: en el DOM la fila de la escena que entra queda en opacidad 0 e inert hasta ser liveScene', () => {
    for (const W of [390, 1280]) {
      const geo = { W, H: W < 760 ? 640 : 800, p: 0 }
      const { h, fxAll, unmount } = renderMotion(geo)
      const caps = fxAll('cap')
      const rowsOf = (s: number) => Array.from(caps[s].querySelectorAll<HTMLElement>('[data-fx="ctas"]'))
      for (const { from, to, ps } of CROSSINGS) {
        act(() => {
          h.scroll(ps[0])
          h.step(200)
        })
        let sawHiddenEntry = false
        let sawEntryLive = false
        for (const p of ps) {
          act(() => {
            h.scroll(p)
            h.step(20)
          })
          const msg = `W=${W} p=${p} ${from}→${to}`
          const live = caps.findIndex((c) => c.style.pointerEvents === 'auto')
          const entering = rowsOf(to)
          const leaving = rowsOf(from)
          if (live === to) {
            sawEntryLive = true
            // En el mismo frame en que recibe el puntero, su fila recupera la opacidad.
            entering.forEach((row) => expect(row.style.opacity, msg).toBe(''))
          } else {
            const textOp = Number(caps[to].style.opacity)
            if (textOp > 0) sawHiddenEntry = true
            entering.forEach((row) => {
              expect(row.style.opacity, msg).toBe('0')
              expect(row.hasAttribute('inert'), msg).toBe(true)
            })
          }
          if (live === from) {
            // La escena que sale conserva su opacidad y su puntero.
            leaving.forEach((row) => expect(row.style.opacity, msg).toBe(''))
            expect(Number(caps[from].style.opacity), msg).toBeGreaterThanOrEqual(0.5)
          }
        }
        // El tramo del defecto (texto que entra visible sin puntero) existe y quedó cubierto.
        expect(sawHiddenEntry, `W=${W} ${from}→${to}`).toBe(true)
        expect(sawEntryLive, `W=${W} ${from}→${to}`).toBe(true)
      }
      unmount()
      vi.unstubAllGlobals()
    }
  }, 30_000)
})
