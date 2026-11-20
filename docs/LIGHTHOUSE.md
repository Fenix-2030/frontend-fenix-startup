# Lighthouse CI (SCRUM-182 · épica SCRUM-181 "Lighthouse 100")

Lighthouse corre en CI en cada PR a `develop`/`main`, en cada push y a mano (`workflow_dispatch`), en el
job **`lighthouse`** de `.github/workflows/ci.yml`. Es un job **separado y en paralelo** al job `ci`
(lint · test · build · audit), que no cambia. Mide **8 URLs × mobile/desktop × 3 corridas** (48
corridas) y falla si una categoría de una URL queda bajo su umbral.

## Línea base

- **Fecha:** 2026-11-13 · **SHA de `develop`:** `60240484` (`6024048`, PR #81)
- **Herramientas:** `@lhci/cli` 0.16.1 (Lighthouse 13.6.0) · Google Chrome for Testing 153.0.8010.12
  (headless) · Node 22
- **Dónde:** entorno de desarrollo del agente (Linux, sin el runner `wsl-fenix-1`). Los puntajes del
  runner pueden diferir, sobre todo en performance (ver "Ruido").
- **Valor:** puntaje × 100 de la corrida representativa (`median-run`, la que evalúa `lhci assert`).
  En las 16 combinaciones URL/preset coincide con la mediana de cada categoría por separado.

| # | URL | Sesión | Mobile P | Mobile A | Mobile BP | Mobile SEO | Desktop P | Desktop A | Desktop BP | Desktop SEO |
| --- | --- | --- | --: | --: | --: | --: | --: | --: | --: | --: |
| 1 | `/` | anónima | 92 | 100 | 96 | 82 | 100 | 100 | 96 | 82 |
| 2 | `/login` | anónima | 100 | 100 | 96 | 82 | 100 | 100 | 96 | 82 |
| 3 | `/registro` | anónima | 100 | 100 | 96 | 82 | 100 | 100 | 96 | 82 |
| 4 | `/muro` | mock | 90 | 100 | 100 | 82 | 100 | 100 | 100 | 82 |
| 5 | `/teams` | mock | 100 | 100 | 100 | 82 | 100 | 100 | 100 | 82 |
| 6 | `/profile` | mock | 90 | 100 | 100 | 82 | 100 | 100 | 100 | 82 |
| 7 | `/partidos/:id` (El Desafío) | mock | 92 | 100 | 100 | 82 | 100 | 100 | 100 | 82 |
| 8 | `/partidos/nuevo` | mock | 92 | 100 | 100 | 82 | 99 | 100 | 100 | 82 |

P = performance · A = accessibility · BP = best-practices · SEO = seo.

Corridas de performance mobile (para dimensionar el ruido): `/` 93/92/92 · `/muro` 87/90/90 ·
`/profile` 90/90/90 · `/partidos/:id` 92/100/92 · `/partidos/nuevo` 100/91/92; el resto 100/100/100.
Desktop: 100 en las tres corridas, salvo `/partidos/nuevo` 99/99/99.

### Qué falta para 100 (para SCRUM-183 a 186)

| Categoría | Auditorías que fallan | Dónde |
| --- | --- | --- |
| SEO (82) | `meta-description` (no hay `<meta name="description">`) y `robots-txt` (no existe `public/robots.txt`: `serve` reescribe `/robots.txt` a `index.html`, que no es un robots válido) | las 8 URLs |
| Best Practices (96) | `errors-in-console`: el `POST /api/auth/refresh` responde 401 a un visitante sin sesión y Chrome lo registra como error de red. Es lo mismo que pasa en producción | `/`, `/login`, `/registro` |
| Performance mobile (90–92) | LCP/TBT del bundle principal (Vite avisa de un chunk > 500 kB) | `/`, `/muro`, `/profile`, `/partidos/*` |
| Accessibility | — (100 en todas) | — |

Lighthouse 13 trae además la categoría `agentic-browsing` (50 en la base): no se evalúa.

## Umbrales aplicados

Viven en **`lighthouse/thresholds.json`** (un umbral por preset × URL × categoría) y **solo pueden
subir**: una tarjeta que baje uno se rechaza en review. Regla:

- **Accessibility, Best Practices y SEO:** línea base redondeada hacia abajo al múltiplo de 0.05
  (0.96 → 0.95, 0.82 → 0.80, 1.00 → 1.00). Estas categorías son deterministas.
- **Performance:** la misma regla **y un escalón más abajo (−0.05)**. Motivo medido: en una segunda
  corrida sobre el mismo build y la misma máquina, `/muro` mobile dio 0.87 contra una base de 0.90,
  así que el umbral 0.90 habría dado un rojo falso. Las tarjetas de performance (SCRUM-183) suben estos
  valores a medida que dejen margen real.

| URL | Mobile P | Mobile A | Mobile BP | Mobile SEO | Desktop P | Desktop A | Desktop BP | Desktop SEO |
| --- | --: | --: | --: | --: | --: | --: | --: | --: |
| `/` | 0.85 | 1.00 | 0.95 | 1.00 | 0.95 | 1.00 | 0.95 | 1.00 |
| `/login` | 0.95 | 1.00 | 0.95 | 1.00 | 0.95 | 1.00 | 0.95 | 1.00 |
| `/registro` | 0.95 | 1.00 | 0.95 | 1.00 | 0.95 | 1.00 | 0.95 | 1.00 |
| `/muro` | 0.85 | 1.00 | 1.00 | 0.60 | 0.95 | 1.00 | 1.00 | 0.60 |
| `/teams` | 0.95 | 1.00 | 1.00 | 0.60 | 0.95 | 1.00 | 1.00 | 0.60 |
| `/profile` | 0.85 | 1.00 | 1.00 | 0.60 | 0.95 | 1.00 | 1.00 | 0.60 |
| `/partidos/:id` | 0.85 | 1.00 | 1.00 | 0.60 | 0.95 | 1.00 | 1.00 | 0.60 |
| `/partidos/nuevo` | 0.85 | 1.00 | 1.00 | 0.60 | 0.90 | 1.00 | 1.00 | 0.60 |

**SEO (SCRUM-186).** Las tres públicas (`/`, `/login`, `/registro`) exigen **SEO 1.00**. Las cinco rutas
con sesión (`/muro`, `/teams`, `/profile`, `/partidos/:id`, `/partidos/nuevo`) llevan `noindex`, por lo
que Lighthouse les resta la auditoría `is-crawlable` (SEO medido: 63): **su SEO no es objetivo** y su
umbral es 0.60, un piso que solo detecta una regresión grave. Este es el único caso en que un umbral baja
(de 0.80 a 0.60), porque el `noindex` es deliberado y el 0.80 provisional de #82 se fijó sin él.

## Cómo funciona

| Pieza | Qué hace |
| --- | --- |
| `npm run lhci:build` | `npm run build` con `VITE_API_URL=http://127.0.0.1:4010` (y `VITE_GTM_ID`/`VITE_GOOGLE_CLIENT_ID` vacíos). Este build **nunca se despliega**; el de Heroku/Netlify sigue pasando por `check-build-env.mjs` (exige https) |
| `scripts/lhci-mock-api.mjs` | API de mentira con `node:http`, sin dependencias, en `127.0.0.1:4010`. Responde con la forma real del contrato (`src/services/*.ts`) y datos ficticios para que cada pantalla se pinte completa. CORS con origen exacto y `credentials`. **Ruta sin mock = 501**, que se registra y hace fallar el job |
| `scripts/lhci-serve.mjs` | `startServerCommand` de LHCI: levanta el mock y sirve `dist/` con `serve --config serve.json` (mismas cabeceras y rewrites SPA que producción) en **:4173** (con sesión) y **:4174** (anónimo) |
| `lighthouse/lhci-config.cjs` | URLs, presets y aserciones (`minScore` con `aggregationMethod: "median-run"` por URL) |
| `lighthouserc.mobile.cjs` / `lighthouserc.desktop.cjs` | Config de cada preset (mobile = el de Lighthouse por defecto; desktop = `preset: "desktop"`) |
| `scripts/lhci-run.mjs` (`npm run lhci`) | `lhci autorun` por preset, revisa el registro del mock y escribe `lhci-report/summary.md` (también en el resumen del job) |

**Sesión.** La app pide `POST /api/auth/refresh` al montar. El mock responde 200 (token de mentira,
sin cookie) a las peticiones que vienen de `http://127.0.0.1:4173` y **401** a las que vienen de
`http://127.0.0.1:4174`. Las pantallas públicas (`/`, `/login`, `/registro`) se miden en :4174 porque
**la landing sí cambia según la sesión**: con sesión `/` redirige a `/muro` (SCRUM-172). `ANON=1`
fuerza el modo anónimo para todo (útil en local).

### Al agregar un endpoint que usa una página medida, agrega su mock

Regla para toda tarjeta de frontend: si una de las 8 páginas medidas (incluidos componentes que se
montan en ella, como la campana o una tarjeta del Muro) empieza a llamar a un endpoint nuevo, o a uno
existente con un parámetro que cambia la respuesta (p. ej. `?pendingResult=true`), **agrega su ruta en
la tabla `routes` de `scripts/lhci-mock-api.mjs` en el mismo PR**, con la forma real del contrato y
datos ficticios que pinten el estado que ve un usuario típico. Sin mock:

- el mock responde **501**, Chrome lo registra en la consola y baja Best Practices (`errors-in-console`)
  de esa URL, y
- el job falla con una línea por ruta (`✖ [mobile] Rutas de API sin mock …` seguida de `GET /api/…  (xN)`)
  y una **anotación** `Lighthouse mobile · ruta de API sin mock` con método + ruta, visible en el check
  del PR sin abrir el log.

Antecedente (SCRUM-182, 2026-11-17): #86 sumó `GET /api/notifications/unread-count` y
`GET /api/notifications` al Muro sin mock; el push a `develop` del merge de #82 quedó rojo.

Para ver qué llama cada página: `node scripts/lhci-serve.mjs`, abre la URL y mira
`.lighthouseci/mock-api-report.json` (`byRoute` y `unmocked`).

**Qué no mide (validable solo en prod):** HTTPS real, latencia real del backend, cabeceras del
servidor de producción y los scripts de terceros que el build de producción sí carga (Google Tag
Manager con consentimiento y Google Sign-In). Para eso, PageSpeed Insights sobre producción tras el deploy.

## Correr en local

```bash
npm ci
npm run lhci:build                                  # build contra el mock
CHROME_PATH=/usr/bin/google-chrome npm run lhci     # 48 corridas, ~9 min
LHCI_PRESETS=mobile npm run lhci                    # un solo preset, ~4–5 min
```

Reportes: `lhci-report/<preset>/*.report.html` (uno por corrida), `lhci-report/<preset>/manifest.json`,
`lhci-report/mock-api-<preset>.json` (registro del mock) y `lhci-report/summary.md`. Para mirar una
pantalla a mano: `node scripts/lhci-serve.mjs` y abre `http://127.0.0.1:4173/muro`.

## Chrome en el runner

`@lhci/cli` no trae Chrome. El paso "Resolver Chrome" del job lo busca en este orden:

1. `CHROME_PATH`, si apunta a un ejecutable.
2. `google-chrome-stable`, `google-chrome`, `chromium` o `chromium-browser` en el `PATH`.
3. Si no hay ninguno: instala **Chrome for Testing** de la versión mayor fijada en el job
   (`LHCI_CHROME_BUILD: '153'`) con `@puppeteer/browsers` (ya viene con `@lhci/cli`, sin descargas de npm)
   en `$RUNNER_TOOL_CACHE/chrome-lhci`, que persiste entre runs. El zip se extrae con `yauzl`
   (devDependency), porque el runner `wsl-fenix-1` no tiene `unzip` (primer run del job, 2026-11-13):

   ```bash
   npx --no-install browsers install chrome@153 --path "$RUNNER_TOOL_CACHE/chrome-lhci" --format '{{path}}'
   ```

Chrome corre con `--headless=new --no-sandbox --disable-dev-shm-usage` (WSL2 y usuario sin sandbox).
El workflow no usa `sudo`. Si Chrome no arranca porque faltan librerías del sistema, el paso falla,
lista las que faltan (`ldd … | grep 'not found'`) e imprime el comando para el dueño del runner.

**Estado de `wsl-fenix-1`:** no trae Chrome del sistema ni `unzip`. El job instala Chrome for Testing
**153.0.8010.52** en la caché del runner (`$RUNNER_TOOL_CACHE/chrome-lhci`). Las librerías del sistema
que Chrome necesita (`libnspr4`, `libnss3`, `libasound2t64`) las instaló el dueño el 2026-11-16 con
`sudo apt-get install -y libnspr4 libnss3 libasound2t64`. Si se reinstala WSL o se cambia de runner,
hay que repetirlo. Alternativa con la lista exacta que trae ese build de Chrome (`deb.deps`; es lo que
hace `@puppeteer/browsers --install-deps`):

```bash
sudo apt-get update && sudo apt-get satisfy -y --no-install-recommends \
  "$(paste -sd, /home/pc/actions-runner-fenix-1/_work/_tool/chrome-lhci/chrome/linux-153.0.8010.52/chrome-linux64/deb.deps)"
```

Alternativa equivalente: instalar Google Chrome estable del sistema (`google-chrome-stable`, que
arrastra sus dependencias con apt). El job lo detecta solo y deja de usar Chrome for Testing.

Para que las comparaciones sean estables conviene que el runner use siempre el mismo Chrome: anota la
versión que imprime el paso (`--version`) al subir `LHCI_CHROME_BUILD`.

## Tiempo del job

- **Runner `wsl-fenix-1` (2026-11-16, PR #82 @ `fbb8ef33`, verde):** job completo **10 min 5 s**.
  Checkout + setup-node 23 s · `npm ci` 38 s · `lhci:build` 7 s · Resolver Chrome 1 s (desde la caché) ·
  `npm run lhci` **8 min 40 s** (mobile 261 s, desktop 259 s) · artefacto 6 s (11 MB). El PR de prueba
  #83 (rojo por accessibility) tardó 9 min 53 s. El job `ci` sigue en ~2 min y corre en el mismo
  runner, así que el PR espera los dos en serie: ~12 min en total.
- **Entorno del agente:** 517 s de `lhci` + build ≈ 9 min, casi igual que el runner.
- **Puntajes en el runner:** la corrida representativa coincide con la línea base o queda por encima
  (mobile `/muro` 0.92, `/profile` 0.90–1.00, `/partidos/nuevo` 1.00). Ninguna URL quedó a menos de
  0.05 de su umbral en dos runs (#82 y #83).
- Meta ≤ 15 min, `timeout-minutes: 25`. Si en el runner pasa de 15 min, la propuesta (en un PR, no por
  cuenta propia) es bajar a 1 corrida las URLs de la misma plantilla, sin quitar presets ni categorías.

## Reporte del CI

El job sube el artefacto **`lighthouse-report`** (`actions/upload-artifact@v4`, `if: always()`,
14 días) con el contenido de `lhci-report/`. Sin `temporary-public-storage`, sin servidor LHCI y sin
tokens ni secretos. Un rojo nombra en el log el preset (`=== Lighthouse CI · preset mobile ===`), la URL,
la categoría, el umbral (`expected`) y el puntaje (`found`), y lo repite en `summary.md`. Además, en
GitHub Actions cada aserción fallida y cada ruta sin mock salen como **anotación `::error`** del check
(`Lighthouse <preset> · <URL>: categories:<categoría>: puntaje X, umbral Y`), legibles desde la API de
check-runs y la pestaña del PR aunque no se tenga acceso al log del job.
