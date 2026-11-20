// SCRUM-182 · Corre Lighthouse CI en mobile y desktop (3 corridas por URL, umbrales de
// lighthouse/thresholds.json) y falla si:
//   - alguna categoría de alguna URL/preset queda bajo su umbral (lo informa `lhci assert`), o
//   - la API de mentira respondió 501 a alguna ruta (pantalla que llama a una API sin mock).
// Deja en lhci-report/: el HTML/JSON de cada corrida por preset, el registro del mock y summary.md.
// Uso: `npm run lhci` (requiere `npm run lhci:build` antes). `LHCI_PRESETS=mobile` corre uno solo.
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'

const require = createRequire(import.meta.url)
const { PAGES, CATEGORIES } = require('../lighthouse/lhci-config.cjs')
const thresholds = require('../lighthouse/thresholds.json')

const REPORT_DIR = 'lhci-report'
const presets = (process.env.LHCI_PRESETS ?? 'mobile,desktop').split(',').map((p) => p.trim()).filter(Boolean)
const lhciBin = join(dirname(require.resolve('@lhci/cli/package.json')), 'src', 'cli.js')

rmSync(REPORT_DIR, { recursive: true, force: true })
mkdirSync(REPORT_DIR, { recursive: true })

const failures = []
// En GitHub Actions, `::error` deja una anotación en el check (visible en la API de check-runs y
// en la pestaña del PR sin abrir el log): método + ruta sin mock, o URL/categoría/umbral/puntaje.
const escapeData = (text) => text.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A')
const escapeProperty = (text) => escapeData(text).replace(/:/g, '%3A').replace(/,/g, '%2C')
const annotate = (title, message) => {
  if (process.env.GITHUB_ACTIONS === 'true') console.log(`::error title=${escapeProperty(title)}::${escapeData(message)}`)
}
const keyOfUrl = new Map(PAGES.map(([key, url]) => [url, key]))
const results = {}
const started = Date.now()

for (const preset of presets) {
  const mockReport = join(REPORT_DIR, `mock-api-${preset}.json`)
  console.log(`\n=== Lighthouse CI · preset ${preset} ===`)
  const t0 = Date.now()
  const run = spawnSync(process.execPath, [lhciBin, 'autorun', `--config=./lighthouserc.${preset}.cjs`], {
    stdio: 'inherit',
    env: { ...process.env, LHCI_MOCK_REPORT: mockReport },
  })
  const seconds = Math.round((Date.now() - t0) / 1000)
  console.log(`=== preset ${preset}: lhci terminó con código ${run.status} en ${seconds} s ===`)
  if (run.status !== 0) failures.push(`${preset}: lhci autorun salió con código ${run.status} (ver arriba: URL, categoría, umbral y puntaje)`)

  // Aserciones fallidas de este preset (las escribe `lhci assert` dentro de autorun).
  const assertionsPath = join('.lighthouseci', 'assertion-results.json')
  if (run.status !== 0 && existsSync(assertionsPath)) {
    const assertions = JSON.parse(readFileSync(assertionsPath, 'utf8'))
    for (const a of Array.isArray(assertions) ? assertions : []) {
      if (a.passed || a.level !== 'error') continue
      const key = keyOfUrl.get(a.url) ?? a.url
      const found = typeof a.actual === 'number' ? a.actual.toFixed(2) : String(a.actual)
      annotate(`Lighthouse ${preset} · ${key}`, `${a.auditProperty ?? a.auditId ?? a.name}: puntaje ${found}, umbral ${a.expected} (${a.url})`)
    }
  }

  if (existsSync(mockReport)) {
    const report = JSON.parse(readFileSync(mockReport, 'utf8'))
    const unmocked = Object.entries(report.unmocked)
    if (unmocked.length > 0) {
      failures.push(`${preset}: la API de mentira respondió 501 a rutas sin mock: ${unmocked.map(([k, n]) => `${k} (x${n})`).join(', ')}`)
      console.error(`\n✖ [${preset}] Rutas de API sin mock (la página recibió 501; agrega cada una a \`routes\` en scripts/lhci-mock-api.mjs):`)
      for (const [route, count] of unmocked) {
        console.error(`    ${route}  (x${count})`)
        annotate(`Lighthouse ${preset} · ruta de API sin mock`, `${route} respondió 501 (x${count}). Agrega su mock en scripts/lhci-mock-api.mjs (docs/LIGHTHOUSE.md)`)
      }
    }
  } else {
    failures.push(`${preset}: no se generó el registro del mock (${mockReport})`)
    annotate(`Lighthouse ${preset}`, `no se generó el registro del mock (${mockReport}): ¿arrancó scripts/lhci-serve.mjs?`)
  }

  const manifestPath = join(REPORT_DIR, preset, 'manifest.json')
  if (existsSync(manifestPath)) {
    results[preset] = JSON.parse(readFileSync(manifestPath, 'utf8'))
  }
}

// summary.md: corrida representativa (median-run, la que evalúa `assert`) contra el umbral.
const urlToKey = new Map(PAGES.map(([key, url]) => [url, key]))
const lines = [
  '# Lighthouse CI · resumen',
  '',
  `Duración total: ${Math.round((Date.now() - started) / 1000)} s · Corrida representativa (median-run) por URL. Formato: puntaje / umbral.`,
  '',
]
for (const preset of presets) {
  const manifest = results[preset] ?? []
  lines.push(`## ${preset}`, '', `| URL | ${CATEGORIES.join(' | ')} |`, `| --- | ${CATEGORIES.map(() => '---').join(' | ')} |`)
  for (const [key, url] of PAGES) {
    const entry = manifest.find((m) => m.url === url && m.isRepresentativeRun)
    const cells = CATEGORIES.map((category) => {
      const score = entry?.summary?.[category]
      const min = thresholds[preset]?.[key]?.[category]
      const mark = typeof score === 'number' && score < min ? ' ✖' : ''
      return `${typeof score === 'number' ? score.toFixed(2) : '—'} / ${min ?? '—'}${mark}`
    })
    lines.push(`| \`${urlToKey.get(url) ?? url}\` | ${cells.join(' | ')} |`)
  }
  lines.push('')
}
lines.push(failures.length ? `## Fallos\n\n${failures.map((f) => `- ${f}`).join('\n')}\n` : '## Resultado\n\nVerde: todas las categorías sobre su umbral y 0 rutas sin mock.\n')
writeFileSync(join(REPORT_DIR, 'summary.md'), lines.join('\n'))
if (process.env.GITHUB_STEP_SUMMARY) writeFileSync(process.env.GITHUB_STEP_SUMMARY, lines.join('\n'), { flag: 'a' })

console.log(`\n${lines.join('\n')}`)
if (failures.length) {
  annotate('Lighthouse CI', failures.join(' · '))
  console.error(`\n✖ Lighthouse CI falló:\n${failures.map((f) => `  - ${f}`).join('\n')}`)
  process.exit(1)
}
