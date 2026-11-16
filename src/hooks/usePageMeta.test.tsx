import { render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { usePageMeta } from './usePageMeta'
import type { PageMeta } from './usePageMeta'

function Probe(props: PageMeta) {
  usePageMeta(props)
  return null
}

const q = (selector: string) => document.head.querySelector(selector)
const content = (selector: string) => q(selector)?.getAttribute('content') ?? null

describe('usePageMeta (SCRUM-186)', () => {
  beforeEach(() => {
    document.head.innerHTML = ''
    document.title = 'Fénix'
  })
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('pone título y descripción, y al desmontar deja el head como estaba', () => {
    const { unmount } = render(<Probe title="Entrar" description="Descripción de prueba" />)
    expect(document.title).toBe('Entrar')
    expect(content('meta[name="description"]')).toBe('Descripción de prueba')
    unmount()
    expect(document.title).toBe('Fénix')
    expect(q('meta[name="description"]')).toBeNull()
  })

  it('con una meta description ya presente (index.html) la reemplaza y la restaura', () => {
    document.head.innerHTML = '<meta name="description" content="por defecto" />'
    const { unmount } = render(<Probe description="de la ruta" />)
    expect(document.head.querySelectorAll('meta[name="description"]')).toHaveLength(1)
    expect(content('meta[name="description"]')).toBe('de la ruta')
    unmount()
    expect(content('meta[name="description"]')).toBe('por defecto')
  })

  it('con VITE_SITE_URL pone canonical absoluto (sin doble slash)', () => {
    vi.stubEnv('VITE_SITE_URL', 'https://fenix.example/')
    render(<Probe path="/login" />)
    expect(q('link[rel="canonical"]')?.getAttribute('href')).toBe('https://fenix.example/login')
  })

  it('sin VITE_SITE_URL omite canonical, og:url y og:image (no inventa dominio)', () => {
    vi.stubEnv('VITE_SITE_URL', '')
    render(<Probe title="T" description="D" path="/" social />)
    expect(q('link[rel="canonical"]')).toBeNull()
    expect(q('meta[property="og:url"]')).toBeNull()
    expect(q('meta[property="og:image"]')).toBeNull()
    expect(content('meta[property="og:title"]')).toBe('T')
  })

  it('social: Open Graph y Twitter Card completos', () => {
    vi.stubEnv('VITE_SITE_URL', 'https://fenix.example')
    render(<Probe title="Landing" description="Desc" path="/" social />)
    expect(content('meta[property="og:title"]')).toBe('Landing')
    expect(content('meta[property="og:description"]')).toBe('Desc')
    expect(content('meta[property="og:type"]')).toBe('website')
    expect(content('meta[property="og:url"]')).toBe('https://fenix.example/')
    expect(content('meta[property="og:image"]')).toBe('https://fenix.example/favicon.svg')
    expect(content('meta[name="twitter:card"]')).toBe('summary')
  })

  it('noindex agrega robots y lo quita al desmontar', () => {
    const { unmount } = render(<Probe noindex />)
    expect(content('meta[name="robots"]')).toBe('noindex, nofollow')
    unmount()
    expect(q('meta[name="robots"]')).toBeNull()
  })
})
