// SCRUM-182 · `startServerCommand` de Lighthouse CI: levanta la API de mentira y sirve `dist/`
// con `serve --config serve.json` (mismas cabeceras y rewrites SPA que producción) en dos puertos:
//   - 127.0.0.1:4173 → la app con sesión simulada (el mock responde 200 al refresh).
//   - 127.0.0.1:4174 → la misma app, pero el mock trata ese origen como anónimo (refresh 401):
//     ahí se miden la landing, el login y el registro tal como los ve un visitante.
// `dist/` debe estar compilado con VITE_API_URL=http://127.0.0.1:4010 (ver `npm run lhci:build`).
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { startMockApi } from './lhci-mock-api.mjs'

const HOST = '127.0.0.1'
const MOCK_PORT = Number(process.env.LHCI_MOCK_PORT ?? 4010)
const PORTS = { session: 4173, anon: 4174 }

if (!existsSync('dist/index.html')) {
  console.error('✖ Falta dist/: corre `npm run lhci:build` antes (build con VITE_API_URL del mock).')
  process.exit(1)
}

const require = createRequire(import.meta.url)
const serveBin = join(dirname(require.resolve('serve/package.json')), 'build', 'main.js')

const mock = startMockApi({
  port: MOCK_PORT,
  host: HOST,
  allowedOrigins: Object.values(PORTS).map((port) => `http://${HOST}:${port}`),
  anonOrigins: [`http://${HOST}:${PORTS.anon}`],
  forceAnon: process.env.ANON === '1',
  reportPath: process.env.LHCI_MOCK_REPORT ?? '.lighthouseci/mock-api-report.json',
})

const children = Object.values(PORTS).map((port) =>
  spawn(
    process.execPath,
    [serveBin, '--config', 'serve.json', '--no-port-switching', '--no-clipboard', '--listen', `tcp://${HOST}:${port}`],
    { stdio: ['ignore', 'ignore', 'inherit'] },
  ),
)

function shutdown(code) {
  for (const child of children) child.kill('SIGTERM')
  void mock.close().finally(() => process.exit(code))
}

for (const child of children) {
  child.on('exit', (code, signal) => {
    if (signal !== 'SIGTERM') {
      console.error(`✖ serve terminó (code=${code}, signal=${signal}).`)
      shutdown(1)
    }
  })
}
process.on('SIGINT', () => shutdown(0))
process.on('SIGTERM', () => shutdown(0))

async function waitFor(url, timeoutMs = 20_000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url)
      if (response.ok) return
    } catch {
      // Todavía no escucha.
    }
    await new Promise((done) => setTimeout(done, 200))
  }
  throw new Error(`No respondió a tiempo: ${url}`)
}

try {
  await Promise.all(Object.values(PORTS).map((port) => waitFor(`http://${HOST}:${port}/`)))
  // lighthouserc*.cjs espera este texto (`startServerReadyPattern`).
  console.log(`lhci-serve listo: sesión http://${HOST}:${PORTS.session} · anónimo http://${HOST}:${PORTS.anon}`)
} catch (error) {
  console.error(`✖ ${error instanceof Error ? error.message : String(error)}`)
  shutdown(1)
}
