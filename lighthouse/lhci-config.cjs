// SCRUM-182 · Configuración compartida de Lighthouse CI (la usan lighthouserc.mobile.cjs y
// lighthouserc.desktop.cjs). Las URLs son las rutas reales de src/constants/routes.ts; los
// umbrales viven en lighthouse/thresholds.json y SOLO pueden subir (CLAUDE.md, épica SCRUM-181).
const thresholds = require('./thresholds.json')

const HOST = '127.0.0.1'
/** Puerto "con sesión" y puerto "anónimo" de scripts/lhci-serve.mjs (el mock decide por origen). */
const SESSION = `http://${HOST}:4173`
const ANON = `http://${HOST}:4174`

/** Partido fixture del mock (FIXTURE_MATCH_ID en scripts/lhci-mock-api.mjs). */
const FIXTURE_MATCH_ID = 'match-desafio'

/** [clave en thresholds.json, URL]. La clave es la ruta; el origen dice si hay sesión. */
const PAGES = [
  ['/', `${ANON}/`],
  ['/login', `${ANON}/login`],
  ['/registro', `${ANON}/registro`],
  ['/muro', `${SESSION}/muro`],
  ['/teams', `${SESSION}/teams`],
  ['/profile', `${SESSION}/profile`],
  ['/partidos/:id', `${SESSION}/partidos/${FIXTURE_MATCH_ID}`],
  ['/partidos/nuevo', `${SESSION}/partidos/nuevo`],
]

const CATEGORIES = ['performance', 'accessibility', 'best-practices', 'seo']

function escapeRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** @param {'mobile' | 'desktop'} preset */
function lhciConfig(preset) {
  const presetThresholds = thresholds[preset]
  const assertMatrix = PAGES.map(([key, url]) => {
    const pageThresholds = presetThresholds[key]
    if (!pageThresholds) throw new Error(`lighthouse/thresholds.json: falta ${preset} › ${key}`)
    return {
      matchingUrlPattern: `^${escapeRegex(url)}$`,
      assertions: Object.fromEntries(
        CATEGORIES.map((category) => [
          `categories:${category}`,
          ['error', { minScore: pageThresholds[category], aggregationMethod: 'median-run' }],
        ]),
      ),
    }
  })

  return {
    ci: {
      collect: {
        url: PAGES.map(([, url]) => url),
        numberOfRuns: 3,
        startServerCommand: 'node scripts/lhci-serve.mjs',
        startServerReadyPattern: 'lhci-serve listo',
        startServerReadyTimeout: 30000,
        // chrome-launcher usa CHROME_PATH si está definida (ver docs/LIGHTHOUSE.md).
        settings: {
          ...(preset === 'desktop' ? { preset: 'desktop' } : {}),
          chromeFlags: '--headless=new --no-sandbox --disable-dev-shm-usage',
        },
      },
      assert: { assertMatrix },
      upload: { target: 'filesystem', outputDir: `./lhci-report/${preset}` },
    },
  }
}

module.exports = { lhciConfig, PAGES, CATEGORIES }
