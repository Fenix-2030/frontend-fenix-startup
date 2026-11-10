import { describe, expect, it } from 'vitest'
import indexHtml from '../index.html?raw'

// SCRUM-130: el navegador pedía /favicon.ico y recibía 404 en todas las páginas.
// Vite copia `public/` tal cual a la raíz de `dist/`, así que basta con que los archivos
// existan ahí y que index.html los declare.
const publicFiles = import.meta.glob('../public/favicon.*', { query: '?raw', import: 'default', eager: true })

describe('favicon (SCRUM-130)', () => {
  it('index.html declara el favicon SVG y el .ico de respaldo', () => {
    expect(indexHtml).toMatch(/<link rel="icon" href="\/favicon\.svg" type="image\/svg\+xml"/)
    expect(indexHtml).toMatch(/<link rel="icon" href="\/favicon\.ico" sizes="32x32"/)
  })

  it('public/ trae favicon.svg y favicon.ico', () => {
    expect(Object.keys(publicFiles).sort()).toEqual(['../public/favicon.ico', '../public/favicon.svg'])
  })

  it('el SVG usa los colores Pizarra (tiza sobre carbón)', () => {
    const svg = publicFiles['../public/favicon.svg'] as string
    expect(svg).toContain('fill="#2b2f33"') // --pz-carbon
    expect(svg).toContain('fill="#f4f1ea"') // --pz-texto
  })
})
