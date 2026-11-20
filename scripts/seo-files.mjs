// SCRUM-186 · Corre después de `vite build`: completa dist/robots.txt y dist/sitemap.xml con el
// origen público (VITE_SITE_URL). Sin la variable NO inventa un dominio: quita la línea `Sitemap:`
// (tiene que ser absoluta) y no publica sitemap.xml. Con un valor inválido, el build falla.
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'

const raw = (process.env.VITE_SITE_URL ?? '').trim()
const robotsPath = 'dist/robots.txt'
const sitemapPath = 'dist/sitemap.xml'
const PLACEHOLDER = '__SITE_URL__'

for (const file of [robotsPath, sitemapPath]) {
  if (!existsSync(file)) {
    console.error(`✖ Falta ${file}: viene de public/ y vite build lo copia a dist/.`)
    process.exit(1)
  }
}

if (raw === '') {
  const robots = readFileSync(robotsPath, 'utf8')
    .split('\n')
    .filter((line) => !line.includes(PLACEHOLDER))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
  writeFileSync(robotsPath, robots.replace(/\s*$/, '\n'))
  rmSync(sitemapPath)
  console.warn('! VITE_SITE_URL vacía: dist/robots.txt sin línea Sitemap y sin dist/sitemap.xml; sin canonical ni og:url.')
  process.exit(0)
}

let url
try {
  url = new URL(raw)
} catch {
  console.error(`✖ VITE_SITE_URL no es una URL válida: "${raw}".`)
  process.exit(1)
}
const local = ['localhost', '127.0.0.1'].includes(url.hostname)
if (url.protocol !== 'https:' && !(local && url.protocol === 'http:')) {
  console.error(`✖ VITE_SITE_URL debe usar https (http solo en localhost): "${raw}".`)
  process.exit(1)
}
if (url.pathname !== '/' || url.search || url.hash || raw.endsWith('/')) {
  console.error(`✖ VITE_SITE_URL debe ser solo el origen, sin ruta ni slash final: "${raw}".`)
  process.exit(1)
}

for (const file of [robotsPath, sitemapPath]) {
  writeFileSync(file, readFileSync(file, 'utf8').replaceAll(PLACEHOLDER, url.origin))
}
console.log(`✔ robots.txt y sitemap.xml con ${url.origin}`)
