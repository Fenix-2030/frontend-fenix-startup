import { describe, expect, it } from 'vitest'
import indexHtml from '../../index.html?raw'
import robotsTxt from '../../public/robots.txt?raw'
import sitemapXml from '../../public/sitemap.xml?raw'
import { PUBLIC_PAGES_SEO } from './seo'
import { ROUTES } from './routes'
import { PROTECTED_ROUTES } from '../router'

describe('SEO de rutas públicas (SCRUM-186)', () => {
  it('cubre exactamente /, /login y /registro', () => {
    expect(PUBLIC_PAGES_SEO.map((p) => p.path)).toEqual([ROUTES.home, ROUTES.login, ROUTES.register])
  })

  it('título y descripción: no vacíos, distintos entre las tres y descripción ≤ 160', () => {
    for (const page of PUBLIC_PAGES_SEO) {
      expect(page.title.trim()).not.toBe('')
      expect(page.description.trim()).not.toBe('')
      expect(page.description.length).toBeLessThanOrEqual(160)
    }
    expect(new Set(PUBLIC_PAGES_SEO.map((p) => p.title)).size).toBe(3)
    expect(new Set(PUBLIC_PAGES_SEO.map((p) => p.description)).size).toBe(3)
  })

  it('sitemap.xml lista solo las rutas públicas', () => {
    const paths = [...sitemapXml.matchAll(/<loc>__SITE_URL__([^<]*)<\/loc>/g)].map((m) => m[1])
    expect(paths).toEqual(PUBLIC_PAGES_SEO.map((p) => p.path))
  })

  it('robots.txt no permite ninguna ruta con sesión y apunta al sitemap', () => {
    const robots = robotsTxt
    const disallowed = [...robots.matchAll(/^Disallow:\s*(\S+)/gm)].map((m) => m[1])
    for (const { path } of PROTECTED_ROUTES) {
      const base = `/${path.split('/')[1]}`
      expect(disallowed, `${path} debe estar en Disallow`).toContain(base)
    }
    expect(robots).toMatch(/^Sitemap:\s*__SITE_URL__\/sitemap\.xml$/m)
  })

  it('index.html trae descripción y theme-color por defecto', () => {
    const html = indexHtml
    expect(html).toMatch(/<html lang="es">/)
    expect(html).toMatch(/name="description"/)
    expect(html).toMatch(/name="theme-color"/)
  })
})
