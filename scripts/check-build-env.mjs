// SCRUM-21 · Corre antes del build en Heroku (heroku-postbuild) y en Netlify (netlify.toml).
// VITE_API_URL se incrusta en el bundle al compilar: si falta o está mal,
// la app sube igual pero ninguna llamada a la API funciona. Mejor que el
// build falle y Heroku siga sirviendo la versión anterior.
const raw = process.env.VITE_API_URL?.trim() ?? ''

function fail(message) {
  console.error(`\n✖ ${message}`)
  console.error(
    process.env.NETLIFY
      ? '  Configúrala en Netlify: Site configuration → Environment variables → VITE_API_URL\n'
      : '  Configúrala con: heroku config:set VITE_API_URL=https://fenix-backend.herokuapp.com -a fenix-frontend\n',
  )
  process.exit(1)
}

if (!raw) fail('Falta VITE_API_URL.')

let url
try {
  url = new URL(raw)
} catch {
  fail(`VITE_API_URL no es una URL válida: "${raw}".`)
}

if (url.protocol !== 'https:') fail(`VITE_API_URL debe usar https en producción: "${raw}".`)
if (raw.endsWith('/')) fail(`VITE_API_URL no debe terminar en "/": "${raw}".`)
if (url.pathname.replace(/\/$/, '').endsWith('/api')) fail(`VITE_API_URL no debe incluir /api: "${raw}".`)

console.log(`✔ VITE_API_URL = ${url.origin}${url.pathname === '/' ? '' : url.pathname}`)
