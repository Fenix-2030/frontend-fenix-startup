# SPEC — "Encuentra cancha", dirección 1a "Marquesina"

- Épica: SCRUM-74 · Diseño: SCRUM-75 · Implementación: SCRUM-76 (selector, detalle, "Jugar aquí") y SCRUM-77 (registro y teaser de la landing).
- Decisión: founder, 2026-11-04 17:14 → **dirección 1a "Marquesina"** (comentario DECISIÓN 10369 de SCRUM-75). La 1b "Tablero" queda descartada; su código convive en el export, pero **no se porta** (`dir === 'B'`).
- Fuente: `Encuentra Cancha - Tablero.html` (export de Claude Design). El bundle contiene el prototipo `Encuentra Cancha.dc.html` (lógica en `class Component`), `TarjetaCancha.dc.html` y `Cancha.dc.html`. `support.js` es runtime de Claude Design: no se porta.
- Abrir el prototipo: abrir el `.html` en Chrome (funciona sin red). Cada marco es interactivo. El prototipo de 1a por sí solo acepta `#dir=A&motion=3d|estatico&screen=teaser`.
- Capturas (Chrome headless, 2026-11-04): `a390-selector`, `a390-entrar` (momento pico, 300 ms), `a390-detalle`, `a390-proponer`, `a390-registro-errores`, `a390-teaser`, `a390-estatico`, `a320-selector` (scrollWidth = 320), `a1280-selector`, `a1280-detalle`.
- Autor: orquestador con ux-expert, extraído **del código del prototipo** (los valores son los que corren, no una descripción).

> Notación: `W` = ancho de tarjeta, `H` = alto de tarjeta, `d` = distancia de una tarjeta al índice activo (con arrastre, fraccionaria), `ad = |d|`, `s = sign(d)`. "wide" = viewport ≥ 900 px.

---

## 1. Alcance y reparto

| Pantalla del prototipo | Tarjeta | Ruta en la app |
|---|---|---|
| 01 Selector (+ estados, versión estática) | SCRUM-76 | `/venues` (reemplaza el listado actual) |
| Transición "entrar a la cancha" + 02 Detalle | SCRUM-76 | `/venues/:venueId` |
| "Jugar aquí" → 03 Proponer partido | SCRUM-76 | `/partidos/nuevo?teamId=…&venueId=…` (flujo actual de `NewMatch`, ver §9) |
| 03b "Arma tu equipo para jugar aquí" | SCRUM-76 | lleva a `/teams/new` |
| 04 Registrar cancha (3 pasos) + aterrizaje en el selector | SCRUM-77 | `/venues/new` |
| 05 Teaser de la landing (paso 2) | SCRUM-77 | sección diferida de la landing (mismo patrón que la demo de SCRUM-72) |

La pantalla 03 del prototipo es un **marcador** de El Desafío (SCRUM-79): en v1, "Jugar aquí" abre el `NewMatch` real con la cancha y su deporte ya puestos. El "vs" y las tarjetas que caen se implementan en SCRUM-80.

## 2. Identidad y tokens

Toda la experiencia usa la paleta del hero Pizarra (`--pz-*`, `src/landing/pizarra/heroPizarra.css`), con fondo carbón, **también dentro de la app** (hoy la app usa `@theme` claro, "losa"). Hay que hacer `.pz` reutilizable fuera de la landing (o un `PzScope`). El fondo de la app no cambia en las demás pantallas. ⚠ Decisión pendiente P8 de SCRUM-69 (unificar las dos paletas): no bloquea.

| Uso | Token | Valor |
|---|---|---|
| Fondo | `--pz-carbon` | #2B2F33 |
| Superficies, chips apagados, inputs | `--pz-carbon-claro` | #383D42 |
| Banda de la tarjeta activa, sello, acentos, foco, error | `--pz-amarillo` | #F2C230 |
| CTA primario (uno por vista) | `--pz-azul` / hover `--pz-azul-hover` | #1F5FAE / #2569BE |
| Texto | `--pz-texto` / `--pz-texto-2` | #F4F1EA / #D5D0C6 |
| Bordes de controles | `--pz-tile` | #BDB8AE |
| Texto sobre amarillo/blanco/hueso | `--pz-tinta` | #1E2124 |
| Chip de deporte en tarjeta | `--pz-hueso` | #E9E5DC |
| Punto de básquet (nunca texto) | `--pz-naranja` | #E0782F |
| Flecha deshabilitada (borde) | `--pz-gris` | #5B6168 |

Etiquetas de campo como "COMUNA" usan el estilo eyebrow pero en texto-2 (#D5D0C6), no en amarillo.

Tipografía: Archivo variable (titulares 900, `font-stretch` 108 %; nombre de la cancha 900 **125 %** en mayúsculas). Instrument Sans para el cuerpo. Eyebrow: 13 px 600, mayúsculas, tracking .08em. CTA: 16 px 700, alto 52 px, radio 12 px. Foco: `outline 3px #F2C230`, offset 3 px.

Contraste (WCAG 2.x, todos AA): tinta/amarillo 9,66 · texto/carbón 11,96 · texto-2/carbón 8,78 · texto-2/carbón-claro 7,14 · texto/carbón-claro 9,73 · amarillo/carbón (errores, eyebrow) 8,05 · tinta/hueso 12,87 · tinta/blanco 16,18 · blanco/azul 6,35. #5B6168 aparece en el borde de controles deshabilitados (exentos de 1.4.11), en las líneas decorativas del esqueleto de carga y como texto secundario solo sobre blanco (6,26:1, AA; p. ej. "Cancha · puesta" en 03).

## 3. Tarjeta de cancha (`TarjetaCancha`, dirección A)

Contenedor `container-type: inline-size`, radio 18 px, `overflow:hidden`, borde 2 px, columna flex. Todo el contenido es `aria-hidden`: el nombre accesible lo pone el botón que la envuelve (§6).

1. **Banda** (alto mínimo 28 %, padding 12/14/10, contenido abajo): nombre en Archivo 900, wdth 125, mayúsculas, `font-size: clamp(15px, 8.6cqw, 28px)`, line-height .92, tracking −.02em, máximo **3 líneas** (`line-clamp:3`), `overflow-wrap:anywhere`.
2. **Escena** (`flex:1`, fondo carbón, `perspective:700px`): a 10/12 px de inset va la foto (`object-fit:cover`, radio 8) o, **si no hay foto o falla**, la ilustración `Cancha` del deporte (§3.1). `transform: rotateX(tilt)` con `transform-origin: 50% 62%` y `transition: transform 650ms cubic-bezier(.2,.7,.2,1)` (el tilt solo cambia en el momento pico).
   - Sello **"EN TUS COMUNAS"** (`inTeamComunas`): abajo a la derecha, `rotate(-8deg)`, Archivo 900 110 %, 12 px, mayúsculas, padding 5/8, radio 4.
   - Sello **"EJEMPLO"** (solo en el teaser): arriba a la izquierda, fondo hueso y texto tinta.
3. **Info** (padding 10/14/14, gap 8): comuna (15 px 600, una línea con ellipsis; `null` → "Comuna sin indicar") y chips de deporte (13 px 600, padding 4/9, pill; el de básquet lleva un punto naranja de 7 px).

Colores por estado (cambian con `transition: background-color 200ms, border-color 200ms`):

| | Activa (`dim=false`) | Vecina (`dim=true`) |
|---|---|---|
| Banda / texto | #F2C230 / #1E2124 | #383D42 / #D5D0C6 |
| Cuerpo e info / texto | #FFFFFF / #1E2124 | #383D42 / #D5D0C6 |
| Chip / texto | #E9E5DC / #1E2124 | #2B2F33 / #D5D0C6 |
| Líneas de la ilustración | #F2C230 | #BDB8AE |
| Borde | #F2C230 | #383D42 |
| Sello / texto / borde | #F2C230 / #1E2124 / #F2C230 | #383D42 / #F4F1EA / #BDB8AE |
| Sombra | `0 28px 50px -18px rgba(0,0,0,.6)` | ninguna |

Las vecinas se atenúan con color de fondo y escala, **nunca bajando la opacidad del texto** (lección B2 del hero).

### 3.1 Ilustración `Cancha` (SVG 200×120, `aria-hidden`)

`stroke-width` 2 por defecto, `stroke-linejoin: round`, sin relleno, `preserveAspectRatio="xMidYMid meet"`. El color de línea es una prop.
- **Fútbol:** perímetro `rect 6,6 188×108 rx2`, línea central x=100, círculo r=16, áreas `6,32 26×56` y `168,32 26×56`, arcos de arco `6,47 9×26` y `185,47 9×26`.
- **Básquet:** perímetro y línea central, círculo r=12, llaves `6,44 38×32` y `156,44 38×32`, triples `M6 14 H24 A48 48 0 0 1 24 106 H6` y su espejo, aros `circle r3.5` en x=14 y x=186 en naranja (#E0782F, ancho 2).
- **Otro:** perímetro, línea central, círculo r=10 y línea horizontal y=60.

Deporte de la ilustración: el del filtro activo si la cancha lo tiene; si no, el primero de la cancha.

## 4. Selector "Elige tu cancha" (SCRUM-76)

### 4.1 Cabecera y filtros
- Eyebrow "Encuentra cancha" + H1 "Elige tu cancha" (`clamp(34px,5.4vw,74px)`, .95).
- **Chips de deporte** (`role=group`, `aria-label="Deporte"`): Fútbol · Básquet (con punto naranja) · Otro. Alto 44, pill, borde 1,5. Activo: fondo y borde amarillo, texto tinta. Inactivo: carbón-claro, borde tile. Preseleccionado: el deporte del equipo del capitán (o fútbol).
- **Comuna** (`<select>` nativo, alto 48, radio 12, fondo carbón-claro, borde tile, 16 px 600; etiqueta "COMUNA" en eyebrow):
  - primera opción `team` = "Tus comunas primero" (o "Todas las comunas" si el equipo no tiene comunas);
  - `<optgroup>` "Comunas de tu equipo" (si hay) y "Todas las comunas" (las 52 de `GET /api/comunas`).
- Línea de resultado (`aria-hidden`, 15 px texto-2): `"{n} cancha(s) de {fútbol|básquet|otros deportes}"` + `" · tus comunas primero"` / `" en todas las comunas"` / `" en {Comuna}"`. Mientras carga: "Buscando canchas…". El **mismo texto** se anuncia en el `role=status aria-live=polite` global.
- Aviso si el capitán tiene equipo sin comunas y el filtro es `team`: caja carbón-claro con borde tile: "Agrega las comunas de tu equipo para ver primero las cercanas."

Datos: `GET /api/venues?sport=…&forTeamId=<equipo del capitán>` (filtro "team") o `…&forTeamId=…&comunaId=<id>` (comuna concreta: se mantiene `forTeamId` para que una comuna del equipo conserve el sello "En tus comunas"; el backend acepta ambos juntos), `limit=12`, `offset` creciente. Con `forTeamId` el backend ya ordena primero las canchas de las comunas del equipo y marca `inTeamComunas`. Una cancha recién registrada en la sesión va primera (§10.4).

### 4.2 Escena 3D (coverflow "Marquesina")
- Tamaños: `W = wide ? 300 : round(min(270, 0,66·viewportW))`, `H = round(W · 1,38)`. Escena: alto `H + 40`, `perspective: 1200px`, `perspective-origin: 50% 40%`, `overflow:hidden`, `touch-action: pan-y` (el scroll vertical de la página sigue funcionando), sin selección de texto.
- Tarjetas: `position:absolute; left:50%; top:20px; margin-left:-W/2`. **7 nodos reciclados** (índice `k = i mod 7`) alrededor del activo (±3); el resto `display:none`.
- Transformación de cada tarjeta (separación `sp = W · (wide ? 0,72 : 0,76)`):
  ```
  x  = ad ≤ 1 ? d·sp : s·(sp + (ad−1)·sp·0,62)
  tf = translate3d(x, 0, −min(ad,3)·150px) rotateY(−s·min(ad,1)·35deg) scale(1 − min(ad,1)·0,14)
  ```
  → vecinas a **±35°**, **−150 px** de profundidad por paso (tope −450) y escala .86.
- Visibilidad: opacidad 1 si `ad ≤ vis + 0,35` (vis = 1 en mobile, **2 en wide**); si no, 0 + `inert`. `z-index = 100 − round(ad·10)`. `will-change: transform` **solo en la activa**.
- Atenuación: `dim = (i ≠ round(idx + drag))`.

Transiciones (propiedad `transition` de cada tarjeta):

| Situación | Transición |
|---|---|
| Reposo / cambio de índice | `transform 420ms cubic-bezier(.22,1.18,.36,1), opacity 300ms ease` (spring con leve rebote) |
| Arrastrando, sin transición, `ad ≥ vis+1,5` | `none` |
| Filtro: salida | `transform 200ms cubic-bezier(.4,0,1,1), opacity 200ms ease-in` + `translateZ(-500px)` y opacidad 0 |
| Filtro: entrada | `transform 250ms cubic-bezier(0,0,.2,1), opacity 250ms ease-out` desde `translateZ(-500px)` |
| Momento pico (entrar) | `transform 650ms cubic-bezier(.2,.7,.2,1), opacity 400ms ease` |
| Aterrizaje de una cancha nueva | `transform 620ms cubic-bezier(.34,1.35,.5,1), opacity 300ms ease-out` |

Cambio de filtro (deporte o comuna), total ≤ 450 ms: fase `out` (200 ms) → se aplica el filtro con `idx=0` en fase `pre` (sin transición, todo a −500 px y opacidad 0) → dos `requestAnimationFrame` → fase `enter` (250 ms) → `idle`. Se anuncia el resultado.

### 4.3 Interacción
- **Swipe/arrastre** (pointer events en la escena): umbral de 6 px. Si el gesto es más vertical que horizontal, se suelta (scroll). `drag = −dx / sp`. Fuera de los extremos, resistencia ×0,3. Al soltar: `fling = clamp(−vel·160/sp, −3, 3)` (vel en px/ms), `target = round(idx + drag + fling)`. Un click inmediatamente después de arrastrar se ignora.
- **Rueda/trackpad** (listener no pasivo): acumula el delta dominante; con |acumulado| > 50 y ≥ 220 ms desde el último paso, avanza ±1.
- **Teclado** en la región: ← → (±1, foco a la nueva activa), Inicio, Fin (Fin carga todo lo que falte y va a la última).
- **Flechas** 48×48 (radio 12) bajo la escena, alto 72, gap 16, y entre ellas el contador `"{i} de {total}"` (16 px 600, tabular-nums). En los extremos: `aria-disabled="true"`, fondo carbón y borde #5B6168.
- **Tocar una vecina** la trae al centro. **Tocar la activa** = entrar (§5).
- **Prefetch:** cuando `idx ≥ cargadas − 4`, se pide la página siguiente (+12) a los 250 ms.
- **Dock inferior fijo** (fondo carbón, borde superior carbón-claro, padding 12/16 + `safe-area-inset-bottom`, ancho máximo 720): "Registrar cancha" (secundario, ancho natural) + **"Ver cancha"** (primario azul, ocupa el resto) que entra a la activa. Sección con `padding-bottom: 132px` para que el dock no tape contenido.

### 4.4 Estados
- **Carga:** 3 esqueletos en fila (los laterales a escala .86, solapados −0,2·W), radio 18, fondo carbón-claro, con barra de nombre, ilustración `Cancha` en #5B6168 y dos barras. Alto reservado = escena + 72 (sin layout shift). Texto sr-only "Cargando canchas…".
- **Error** (`role=alert`, caja con borde discontinuo tile): ilustración en tile, H2 "No pudimos cargar las canchas", "Revisa tu conexión e intenta de nuevo. Tus filtros se mantienen.", CTA azul "Reintentar". Un 400 de la query restablece los filtros.
- **Vacío:** H2 "Aún no hay canchas de {deporte}[ en {Comuna}]", "Si conoces una, regístrala en un par de pasos y los equipos la van a encontrar.", CTA azul "Registrar una cancha" + secundario "Ver todas las comunas" (solo si hay una comuna elegida: vuelve a "team").
- **Una sola cancha:** sin carrusel, tarjeta centrada (activa) + "1 de 1", también en 2D, y el dock muestra "Ver cancha" (en 3D y en 2D). En 3D, al entrar: `scale(1.06)` + tilt 55°; al aterrizar una cancha nueva parte de `translateY(-40px) scale(.94)` con opacidad 0; transición `transform 500ms cubic-bezier(.34,1.35,.5,1), opacity 300ms`.
- **Comuna `null`:** "Comuna sin indicar". **Sin fotos o foto rota:** ilustración del deporte.

## 5. Momento pico: "entrar a la cancha" (SCRUM-76)

Al elegir la activa (tap, Enter o "Ver cancha"), solo en la versión 3D:
1. Activa: `+ translateZ(260px)` y la escena interna de la tarjeta pasa a `rotateX(55deg)` (de vista de pájaro a rasante), en 650 ms `cubic-bezier(.2,.7,.2,1)`.
2. Las demás: `+ translateZ(-200px)`, opacidad 0 e `inert`.
3. Botón **"Saltar"** arriba a la derecha de la escena (z 300, 44 px de alto). **Escape**, otro tap o "Saltar" van directo al detalle.
4. A los **620 ms** se abre el detalle. Scroll al tope y foco al H1 (`tabindex=-1`). El título se revela con `clip-path: inset(0 100% 0 0) → inset(0 0 0 0)` en 380 ms `cubic-bezier(.2,.7,.2,1)`.
5. **Volver:** se monta el selector en la pose "entrando" sin transición y, tras dos rAF, vuelve a reposo con la transición del pico (camino inverso). Foco a la tarjeta activa.

Duración: ≤ 700 ms hasta montar el detalle (620 ms); el título termina de revelarse ≈ 380 ms después (≈ 1 s en total).

## 6. Detalle de la cancha (SCRUM-76)

- Botón "← Volver a las canchas" (alto 48, borde tile, transparente).
- **Marquesina** (radio 20, fondo amarillo, margen superior 12): eyebrow con la comuna (tinta) y H1 con el nombre: Archivo 900 wdth 125, mayúsculas, `clamp(34px,6.4vw,74px)`, .92, tinta, `overflow-wrap:anywhere`. Debajo, una franja carbón de alto `clamp(110px,16vw,180px)` con `perspective:700px` y la cancha ilustrada **rasante** (`rotateX(55deg)`, origin 50% 70%, padding 12 px 10 %).
- Grilla `repeat(auto-fit, minmax(min(100%,340px),1fr))`, gap 24:
  - **Galería** (`role=region`, `aria-roledescription="galería"`, `aria-label="Fotos de {nombre}"`): scroll horizontal con `scroll-snap x mandatory`, cada foto al 100 %, `aspect-ratio 4/3`, radio 16. Foto que falla → ilustración + pie "No pudimos cargar esta foto". Sin fotos → ilustración + "Aún no hay fotos de esta cancha". Con más de una: flechas 48 px y "Foto {n} de {total}" (`aria-live=polite`). El scroll suave solo existe en la versión 3D.
  - **Dirección:** H2 eyebrow "Dirección", dirección (`clamp(18px,1.6vw,22px)` 600) y "{Comuna} · {Ciudad}".
  - **Cómo llegar ↗** (enlace externo, `target=_blank rel="noopener noreferrer"`, alto 52, borde 2 px amarillo, `aria-label="Cómo llegar a {nombre} (abre Google Maps en otra pestaña)"`): `https://www.google.com/maps/search/?api=1&query=` + `lat,lng` si existen; si no, `encodeURIComponent("{dirección}, {comuna}, {ciudad}")`. Nota bajo el botón: "Abre Google Maps con la ubicación marcada." / "Abre Google Maps buscando la dirección."
  - **Deportes:** pills carbón-claro 15 px 600.
- **Dock** (ancho máximo 560): CTA azul **"Jugar aquí"**. Si el capitán no tiene equipo del deporte de la cancha: **"Arma tu equipo para jugar aquí"**, que lleva a una pantalla intermedia ("Tu plantel" · H1 "Arma tu equipo de {deporte}" · "Para proponer un partido en {cancha} tienes que ser capitán de un equipo de {deporte}…" · CTA "Armar mi equipo" → `/teams/new`).
- **Acciones del dueño (se conservan; el prototipo no las dibuja):** hoy `VenueDetail` muestra "Publicada por {nombre}" y, si el usuario es el dueño (`owner.id`), "Editar" (`venueEditPath`) y "Archivar" (`archiveVenue` con `ConfirmModal`). En la 1a van en un bloque final de la columna derecha, después de "Deportes": línea "Publicada por {nombre}" (14 px, texto-2) y, para el dueño, dos botones secundarios (alto 48, fondo carbón-claro, borde tile; "Archivar" con confirmación). Nunca compiten con "Jugar aquí", el único CTA primario. Quitarlos sería una regresión y requeriría una DECISIÓN del founder.
- Nunca se muestra el **email** del dueño (SCRUM-94 lo quitó del backend; `owner` trae solo `{id, nombre}`), ni horarios ni disponibilidad (AC-2).

## 7. Versión estática / 2D

Se activa con `prefers-reduced-motion: reduce` (reacciona en vivo), alto de viewport < 480 px, `?reduced=1` (convención del hero, SCRUM-98) o **equipo lento**: al montar, si en los primeros 2 s con la pestaña visible hay más de 10 frames y menos de 40 fps.
- Selector (con 2 o más canchas): grilla `repeat(auto-fill, minmax(min(100%, wide ? 240 : 150 px), 1fr))`, gap 14, tarjetas activas (sin dim) con `aspect-ratio 1/1.38`, en páginas de 12 con "Ver más canchas ({n} de {total})". El dock solo tiene "Registrar cancha" (ancho completo); con una sola cancha también muestra "Ver cancha" (§4.4). Una tarjeta abre el detalle directo (sin momento pico).
- Detalle, registro y teaser: mismo contenido y acciones, sin transiciones (galería sin scroll suave, título sin clip-path).
- Mismo contenido, mismas acciones y mismos anuncios que la 3D.

## 8. Accesibilidad

- Región del carrusel: `role=region`, `aria-roledescription="carrusel"`, `aria-label="Canchas"`, con `onKeyDown` (§4.3).
- Cada tarjeta es un `<button>` con nombre accesible `"{nombre}, {comuna}, {deportes con 'y'}[, en tus comunas]"` (p. ej. "Multicancha Villa Olímpica, Ñuñoa, Fútbol y Básquet, en tus comunas"). **Tabindex itinerante:** solo la activa tiene `tabIndex=0`. Las ocultas o con opacidad < .5 llevan `inert` (también todas las no activas durante el pico).
- Anuncios en un único `role=status aria-live=polite` sr-only: resultado del filtro (§4.1) y "Listo: {nombre} ya está en el selector, primera de la lista." tras registrar.
- Foco: al H1 del detalle al entrar, a la tarjeta activa al volver, al título del paso en el registro, al primer campo con error y al aviso de red.
- La escena y las ilustraciones van `aria-hidden`, y el contenido está en texto real.
- Objetivos táctiles ≥ 44 px (chips 44, flechas 48, CTA 52). 390 px primero, 320 px sin scroll horizontal (verificado: scrollWidth 320), 1280 px.

## 9. "Jugar aquí" → proponer partido (SCRUM-76)

Navega a `/partidos/nuevo?teamId={equipo del capitán del deporte}&venueId={id}`. `NewMatch` entra con la cancha ya elegida en el paso "Cancha y horario" y el deporte del equipo. La transición del prototipo (tarjeta de cancha "puesta" que cae: `translateY(-56px) scale(1.06) → none`, 420 ms `cubic-bezier(.22,1.1,.36,1)`, segunda tarjeta +60 ms, disco "vs" `rotate(-90deg) scale(.6) → 0`, 450 ms `cubic-bezier(.34,1.4,.5,1)`) es opcional en SCRUM-76 y obligatoria en El Desafío (SCRUM-80).

**Hueco:** hoy `newMatchPath()` y `NewMatch` solo aceptan `teamId`. SCRUM-76 agrega `venueId` (se lee con `getVenue`; si falla o la cancha no tiene el deporte del equipo, se ignora y se muestra el paso normal).

## 10. Registrar cancha (SCRUM-77)

`/venues/new` con el mismo lenguaje: "← Cancelar", eyebrow "Registrar cancha", H1 "Suma tu cancha", barra de progreso de 3 segmentos (`role=progressbar`, `aria-valuenow`, `aria-valuetext="Paso n de 3"`; relleno amarillo `scaleX` 300 ms) y H2 "Paso {n} de 3 · {Lo básico | Dónde queda | Fotos (opcional)}". Inputs: alto 52, radio 12, fondo carbón-claro, borde 1,5 tile (con error, **2 px amarillo** y mensaje amarillo 14 px 600 debajo, `aria-invalid`, `aria-describedby`).

1. **Lo básico:** "Nombre de la cancha" (máx. 80, placeholder "Ej: Cancha El Aromo") · "Deportes que se juegan" (chips, uno o más; preselecciona el deporte del filtro) · "Comuna" (select con "Elige una comuna", grupos como en §4.1; precarga la comuna del filtro o la primera del equipo).
2. **Dónde queda:** "Dirección" (máx. 200, `autocomplete=street-address`, placeholder "Ej: Av. Grecia 2450") · "Ciudad" (por defecto "Santiago", máx. 100) · "Ubicación en el mapa (opcional)": "Pega las coordenadas o un enlace de Google Maps. No usamos tu GPS." Se acepta cualquier texto que contenga `lat, lng` (regex `(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)`, con rango válido) y se muestra "Ubicación lista: {lat}, {lng}".
3. **Fotos (opcional):** "Por ahora solo enlaces (http o https), hasta 5. Puedes saltarte este paso: mostraremos la ilustración de la cancha." Por cada campo hay una miniatura de 72×54 (la imagen, o la ilustración si está vacía, es inválida o falla), "Enlace de foto {n}", "×" para quitar (`aria-label="Quitar enlace de foto {n}"`) y "+ Agregar otro enlace" (hasta 5). Si la imagen falla: "No pudimos ver esta foto. Revisa el enlace; si la dejas así, mostraremos la ilustración."

Validación en el cliente por paso (no se avanza con errores; el foco va al primero):
- "Escribe el nombre de la cancha" · "Elige al menos un deporte" · "Elige la comuna de la cancha";
- "Escribe la dirección completa (mínimo 5 caracteres)" · "Escribe la ciudad" · "No reconocimos la ubicación. Pega algo como -33.4569, -70.6483";
- "Usa un enlace que empiece con http:// o https://".

Los 400 del backend se muestran en su campo y el registro vuelve al paso de ese campo. **Máximo 3 deportes** (límite del contrato): el prototipo no lo topa, así que en la implementación el chip se deshabilita o se valida.

Dock: "Atrás" (desde el paso 2) + CTA azul "Siguiente" / "Registrar cancha" / "Guardando…" (`aria-busy`). **Red caída:** `role=alert` con borde amarillo: "No pudimos guardar la cancha. Revisa tu conexión: lo que escribiste sigue aquí. Vuelve a tocar «Registrar cancha»." El formulario se conserva.

### 10.4 Aterrizaje
Tras el 201: vuelve al selector con el deporte y la comuna de la cancha nueva (si la comuna es del equipo, filtro "team") e `idx=0`. La cancha nueva va primera. En la versión 3D entra desde `translate3d(0,-70%,300px) rotateX(-30deg)` con opacidad 0 a su pose, en 620 ms `cubic-bezier(.34,1.35,.5,1)`. Se anuncia "Listo: {nombre} ya está en el selector, primera de la lista." y el foco va a la tarjeta.

## 11. Teaser de la landing, paso 2 (SCRUM-77)

Sección diferida (patrón de SCRUM-72: hueco reservado, `React.lazy`, boundary), **sin requests**. Columna de texto: badge "2" (círculo amarillo de 44 px), eyebrow "Cómo funciona · Paso 2", H2 "Encuentra cancha", el párrafo "Busca canchas por comuna y deporte, con dirección y fotos. Si tu cancha no está, la registras en un par de pasos." y CTA azul "Crear cuenta" (`placement` propio para medición). Columna del carrusel:
- 4 canchas **ficticias** con sello "Ejemplo": Cancha Los Aromos (Ñuñoa, fútbol), Multicancha El Roble (La Florida, básquet), Cancha Villa Sur (Maipú, fútbol), Polideportivo Las Acacias (Recoleta, fútbol y básquet). Sin "En tus comunas".
- Tarjeta `tW = wide ? 240 : round(min(220, 0,56·vw))`, `tH = 1,38·tW`, misma transformación §4.2 (sin wide), circular (`d` en −1..2), transición `transform 520ms cubic-bezier(.22,1.1,.36,1), opacity 300ms`.
- **Recorrido automático:** cada 2 200 ms, solo con ≥ 40 % del teaser visible (IntersectionObserver) y la pestaña visible. Se pausa con hover y **se detiene solo tras 12 pasos (3 vueltas)**. "Detener recorrido" mientras corre, "Ver recorrido" para repetirlo. Al recibir foco se detiene.
- Flechas "Ejemplo anterior/siguiente" + "Ejemplo {n} de 4". Swipe con umbral de 40 px. El `aria-live` del teaser está en `off` durante el recorrido automático y pasa a `polite` con la navegación manual ("Ejemplo n de 4: {nombre}, {comuna}").
- Estático: grilla 2×2 de las 4 tarjetas, cada una con su texto sr-only.

## 12. 3D con CSS vs. WebGL

**CSS 3D** (`perspective`, `translate3d`, `rotateY/X`, `scale`), **0 KB adicionales** y sin dependencias nuevas. Todo se anima con `transform` y `opacity` (más `clip-path` en el título y `background-color` en el cambio de estado de la tarjeta, 200 ms). WebGL no se justifica: la escena tiene ≤ 7 planos y el fallback 2D cubre los equipos lentos. Objetivo: 60 fps en desktop medio y ≥ 45 fps en Android de gama media; por debajo de 40 fps, versión 2D (§7).

## 13. Datos y contrato (v1)

- `GET /api/venues` acepta `sport`, `comunaId`, `city`, `forTeamId`, `limit` (1–50, por defecto 20), `offset` e `includeArchived` (no se usa en esta UI), y rechaza parámetros desconocidos. El detalle es `GET /api/venues/:id`, sin email del dueño.
- **Hueco del frontend:** `listVenues()` todavía no envía `comunaId` → SCRUM-76 lo agrega.
- Las comunas son el catálogo de `GET /api/comunas` (ids del backend, no los índices del prototipo).
- Fotos: hoy son URLs externas (SCRUM-29 traerá S3). El patrón rayado "foto de la cancha" del prototipo es un placeholder: se reemplaza por `<img loading="lazy">` con tamaño fijo y onerror → ilustración.
- No existen disponibilidad, horarios, precios, calificaciones ni distancia, y el diseño no los muestra.

## 14. Medición propuesta (sin PII)

`venue_selector_view` (una vez por visita), `venue_open {sport, from:'selector'|'grid'}`, `play_here {sport}` (tap en "Jugar aquí") y `create_venue {sports}` (ya existe). En el teaser, los CTA con `{location:'landing', placement:'teaser_cancha'}`. Nunca nombres de canchas ni ids. Los activadores de GTM los agrega el dueño.

## 15. Notas de la extracción

- El header del prototipo (logo, nav "Mi equipo · Canchas · Partidos" desde 900 px, avatar del equipo con "C") es ilustrativo: la app usa su shell actual.
- La 1b vive en el mismo export: ignorar todo lo condicionado a `dir === 'B'` (anillo cilíndrico, contador grande, banda carbón).
- `a390-estatico.jpg` es una captura de página completa: el dock fijo aparece a media página por cómo se toma la captura; en pantalla va abajo.
- El export no hace requests al abrirse (React, fuentes y subarchivos van empaquetados); solo trae `<link rel=preconnect>` a Google Fonts, que no se portan.
- Verificado en Chrome headless: 320×640 sin scroll horizontal; capturas del selector, pico, detalle, proponer, registro con errores, teaser y estático.
