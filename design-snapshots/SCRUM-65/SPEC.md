# SPEC — Hero A "Pizarra" (landing pública Fénix)

- Épica: SCRUM-65 · Diseño: SCRUM-66 · Implementación: SCRUM-67
- Fuente: `Fenix_Hero_A_-_Pizarra.dc.html` → `template.html` (marcado), `logic.js` (montaje), `fenix-engine.js` (motor). `support.js` es runtime de Claude Design: no se porta.
- Autor: ux-expert (modo AUDITORÍA + extracción de spec), 2026-11-02.
- Verificación: lectura del código + render en Chrome headless del ramal animado (harness sin React con las mismas opciones de `logic.js`) a 1280×800, 390×844, 320×640 y 844×390, con `window.__fxP` = 0 · .3 · .45 · .62 · .72 · .9 · 1.

> Notación: `p` = progreso de scroll del track en [0,1]. `seg(p,a,b)` = clamp((p−a)/(b−a), 0, 1) (lineal). Easings: `out` = 1−(1−t)³ · `inOut` = cúbica in-out · `back` = overshoot c=1.5 (`1+(c+1)(t−1)³+c(t−1)²`) · `expo` = 1−2^(−10t) · `bump(t)` = sin(π·t). `spring(K,C)` = integración semi-implícita `v += (K·(target−x) − C·v)·dt; x += v·dt`, dt acotado a [1 ms, 50 ms]. `it` = ms desde el montaje (animación de entrada, independiente del scroll).

---

## 1. Estructura

```
root (bg #2B2F33, color #F4F1EA, Instrument Sans, overflow-x: clip, lang="es")
└─ track            position:relative; height: 520vh
   └─ stage         position:sticky; top:0; height:100svh; overflow:hidden
      ├─ header     abs top, 64 px: logo FÉNIX (rombo amarillo 11 px rotado 45°) + selector de deporte
      ├─ text       abs left, top 64 px, width min(100%,540px); grid de 4 "caps" apilados (grid-area 1/1)
      ├─ area       abs (posición calculada en JS), pointer-events:none, z 2
      │  ├─ map     (escena 2) 21 tiles de comunas + pins + línea + "home"
      │  ├─ field   (escenas 1–2) SVG de cancha + 8 fichas + 2 cupos + contador
      │  ├─ card-a / card-b / vsdisc / pulse / details / stamp  (escenas 3–4)
      └─ nav "Escenas"  abs bottom, 64 px, 4 botones de progreso
trail ×5 + ball     position:fixed, pointer-events:none, z 60/61 (cursor-pelota)
```

- Recorrido de scroll = 520vh − 100svh ≈ **4,2 alturas de viewport** (1280×800 → 3 360 px; 390×844 → ≈3 545 px).
- `raw = clamp(−track.top / (track.height − innerHeight))`. El motor **suaviza** `P += (raw − P)·(1 − e^(−9·dt))` (constante ≈ 110 ms); snap cuando |raw−P| < 1e−4.
- Escena activa (para nav y `aria-current`): `p<.22 → 0`, `<.50 → 1`, `<.75 → 2`, si no `3`.
- Paradas del nav (`E.STOPS`): `[0, .47, .73, 1]`.
- Loop: `requestAnimationFrame`; con la pestaña oculta usa `setTimeout(32)`. `ResizeObserver(stage)` y `document.fonts.ready` disparan `layout()`.

## 2. Layout (función `area` de `logic.js` + `layout()` del motor)

**Área de la ilustración**

| Ancho del stage | x | y | w | h |
|---|---|---|---|---|
| **≥ 760 px** (texto a la izquierda) | `text.right + 12` | `76` | `max(200, W − x − min(56, 4%·W))` | `H − 148` |
| **< 760 px** (texto arriba) | `14` | `text.bottom + 12` | `W − 28` | `max(160, H − y − 72)` |

`text` mide lo que el cap más alto (los 4 están apilados en la misma celda): la altura la fija la escena 4 (con CTAs).

**Cancha (field)**
- `cs` (diámetro ficha) = round(clamp(min(w,h)·0.095, 32, 54)); `bench` = 1,75·cs; `bh` = max(60, h − bench).
- Escalas: `sL = min(w/1000, bh/600)` (horizontal), `sP = min(w/600, bh/1000)` (vertical). **Portrait si `sP > 1,1·sL`**; viewBox 600×1000 y se intercambian x↔y de líneas y formaciones. Si no, landscape 1000×600.
- Field centrado horizontal, `top = max(0,(bh−fh)/2)`. Luego `cs = round(clamp(min(cs, min(fw,fh)·0.17), 26, 54))`; fuente de ficha = 0,36·cs.
- Grosor de línea constante en pantalla: `stroke-width = 2.5 / s`.
- Banca: fila en `y = fh + 0,52·bench`, 5 posiciones `x_j = fw − 0,55·cs − (4−j)·1,1·cs`; fichas 6–8 en j=0..2, cupos "+" en j=3..4, escala 0,84. Contador "N/10 jugadores" a la izquierda de la banca.
- Líneas (coordenadas 1000×600, espejadas en x=500): fútbol — rectángulo 30..970 × 30..570, medialuna r 80, áreas 30..170 × 170..430, arcos 12..30 × 255..345, punto penal r 5 en (125,300). Básquet — círculo central r 70, zona 30..215 × 225..375, círculo de tiro libre r 60 en (215,300), arco de 3 (r 250 centrado en x=75, ±72°) cerrado a la línea de fondo, aro r 9 en (60,300), tablero x=45 de 272 a 328. Cada trazo subdividido cada ~16 unidades (necesario para la malla).
- Formaciones (5 titulares, 1000×600): fútbol `[330,150] [95,300] [225,300] [330,450] [430,300]`; básquet `[390,300] [305,135] [305,465] [185,210] [165,400]`.

**Mapa (escena 2)**: grilla 6×6 de lado `t = min(w,h)/6,4`; `gx = max(0,(w−6t)/2 − 0,6t)`, `gy = (h−6t)/2`, `gap = max(3, 0,08t)`; fuente de tile = max(9, round(0,14t)). Tiles (col,fila): Renca(1,0) Independencia(2,0) Recoleta(3,0) Vitacura(4,0) Lo Barnechea(5,0) · Pudahuel(0,1) Quinta Normal(1,1) Santiago(2,1) **Providencia(3,1, home)** Las Condes(4,1) · Maipú(0,2) Est. Central(1,2) San Miguel(2,2) **Ñuñoa(3,2)** La Reina(4,2) · Cerrillos(1,3) La Cisterna(2,3) **Macul(3,3)** Peñalolén(4,3) · La Granja(2,4) La Florida(3,4) · Puente Alto(3,5). En negrita las 3 comunas del equipo (borde #F2C230 sólido, fondo rgba(242,194,48,.16), texto #F4F1EA); resto borde rgba(242,194,48,.3), texto #BDB8AE. Pins: Unión Maipú (0,2), Los Tigres de La Florida (3,4), Peñalolén United (4,3, etiqueta a la izquierda), **Deportivo Ñuñoa (3,2, destacado)**. "Home" (Tú · Halcones del Barrio) en el tile `data-home`.

**Tarjetas (escenas 3–4)**: `cw = round(min(260, 0,44·w))`; `ch` = alto real mayor de las 2 tarjetas (fallback 160); disco vs de radio `vr = round(clamp(0,19·cw, 22, 40))`, fuente 0,78·vr. Centro de referencia `fc` = centro del field. `details` (fila de 3 chips) con ancho `w`, en `y = fc.y + ch/2 + 16`.

## 3. Escenas y rangos

| # | Escena | Texto visible (cap) | Ilustración principal | Nav (relleno) |
|---|---|---|---|---|
| 1 | Equipo | p 0 → sale .20–.235 | Cancha con formación + banca + contador | 0–.20 |
| 2 | Rival | entra .205–.245 · sale .48–.515 | Zoom de la cancha a Providencia (.23–.36) → mapa de comunas, pins, línea al rival | .24–.48 |
| 3 | Partido | entra .485–.525 · sale .74–.775 | Mapa sale (.50–.57), tarjetas vuelan desde los lados, vs, pulso, detalles | .52–.74 |
| 4 | Confirmado | entra .745–.785 · no sale | Sello CONFIRMADO, "Aceptó", salto de mini-avatares, párrafo + CTAs (.86–.93) | .78–.98 |

**Caps (texto)** — por escena s con ventana `W[s]` = `[[−1,.2],[.24,.48],[.52,.74],[.78,2]]`:
`in = s==0 ? 1 : out(seg(p, W0−.035, W0+.005))`, `outv = inOut(seg(p, W1, W1+.035))`, `opacity = in·(1−outv)`, `translateY = (1−in)·28 − outv·28 px`, `visibility: hidden` si opacity < .02.

## 4. Elementos animados (`data-fx`)

### 4.1 Entrada (por tiempo, no scroll)
| Elemento | Propiedad | De → a | Tiempo | Curva |
|---|---|---|---|---|
| Líneas de cancha (`g` del deporte) | stroke-dashoffset (pathLength 1) | 1 → 0 | it 100–1200 ms | out |
| Ficha i (0..7) | translate radial desde fuera (`0,85·max(w,h)` en la dirección centro→ficha) + rotate ±140° (signo alterno) | fuera → posición | it `380+95i` … +650 ms | back |
| Ficha i | opacity | 0 → `1 − seg(p,.24,.31)` | aparece en cuanto empieza | — |
| Cupos "+" j (0..1) | scale | 0 → 0,84 | it `1300+120j` … +500 ms | back |
| Contador | opacity | 0 → 1 (×(1−cOut)) | it 500–900 ms | lineal |
| Contador (texto) | "N/10" | N = fichas aterrizadas (0→8) | — | — |

### 4.2 Escena 1 → 2 (scroll)
| Elemento | Propiedad | Valores | Rango p | Curva |
|---|---|---|---|---|
| field | zoom `z` | 0 → 1 → 0 | in .23–.36 · out .50–.60 | inOut × (1 − inOut) |
| field | translate | `(home − fc)·z` | idem | idem |
| field | scale | `lerp(1, 0,6·t/fw, z)` (la cancha cabe en el tile Providencia) | idem | idem |
| field | opacity | 1 → 0,4 | .52–.62 | out |
| fichas, cupos, contador | opacity | 1 → 0 (cOut) | .24–.31 | lineal |
| map | opacity | `mi·(1−mo)` | mi .27–.37 (out) · mo .50–.57 (inOut) | — |
| map | scale | `lerp(.94,1,mi) · lerp(1,1.28,mo)` | idem | — |
| tile (d = distancia en grilla a (3,1)) | opacity 0→1, scale .5→1 | | `.27+.013d` → `.33+.013d` | out |
| home (Tú) | opacity | 0 → 1 | .33–.37 | out |
| pin i (0..3) | opacity `clamp(2t)`, translateY −30 px → 0 | | t = seg(.36+.022i, .41+.022i) | back (posición) |
| pins no destacados | opacity × (1 − 0,55·h) | h: 0 → 1 | .43–.47 | out |
| pin destacado | scale 1 → 1,08 | | .43–.47 | out |
| ring (pin destacado) | scale 1 → 2,8 y opacity (1−f)·h, loop | | ciclo 1 300 ms, visible desde .43 | lineal |
| link (home → rival) | stroke-dashoffset 1 → 0 | | .44–.49 | inOut |

### 4.3 Escena 3 (scroll)
| Elemento | Propiedad | Valores | Rango p | Curva |
|---|---|---|---|---|
| vsdisc | scale `back(vi)·(1 + .22·bump(seg(.655,.70)))`; opacity clamp(2vi) | 0 → 1 (+latido 22 %) | vi .55–.61 | back + bump |
| card-a / card-b | translateX desde ∓`0,8·w` fuera | → `fc.x ∓ (0,55·vr)` (A a la izquierda, ancho cw) | fa .56–.66, `fly = fa^1.7` | potencia 1,7 |
| card-a / card-b | rotate ∓12° → 0 | | fa | out |
| card-a / card-b | opacity 0 → 1 | | clamp(5·fa) (.56–.58) | lineal |
| card-a / card-b | retroceso (choque) ±12 px | | .66–.71 | bump |
| pulse | scale .9 → 3,2; opacity (1−pt)·0,9 | | .66–.73 | out |
| detail i (CANCHA, DÍA, HORA) | opacity 0→1; translateY 14 → 0 px | | `.68+.02i` → `.73+.02i` | out |

### 4.4 Escena 4 (scroll + disparo por umbral)
| Elemento | Propiedad | Valores | Rango p | Curva |
|---|---|---|---|---|
| stamp | scale 2,6 → 1; rotate −26° → −8°; opacity clamp(3·st) | centrado en fc | .78–.84 | expo |
| card-b: "Esperando respuesta…" ↔ "Aceptó el partido ✓" | crossfade opacity | | .79–.81 | lineal |
| tarjetas | dip vertical +6 px (impacto del sello) | | .835–.875 | bump |
| mini-avatares (5 por tarjeta) | salto `y = −|sin(2πt)|·(1−t)·12 px`, t de 0 a 1 en 650 ms, desfase 40 ms por avatar | — | se dispara al cruzar p > .84; se rearma con p < .80 | — |
| late (párrafo + CTAs) | opacity 0→1; translateY 16→0 | | .86–.93 | out |

### 4.5 Barra de progreso (nav)
- `prog-fill` scaleX = seg(p, ventana) con ventanas `[[0,.2],[.24,.48],[.52,.74],[.78,.98]]`; escena 0 con mínimo 0,04.
- Botón activo opacity 1, resto 0,62; `aria-current="step"` en el activo.
- Clic → `scrollTo({ top: trackTop + STOPS[s]·(trackHeight − innerHeight), behavior: 'smooth' })`.

## 5. Interacción de puntero, touch e inclinación

**Origen del objetivo** (prioridad): mouse dentro de la ventana → posición del puntero (fuerza `at = 1`); toque/pointer no-mouse en los últimos 1 200 ms → posición del toque (`at = 1`); inclinación disponible → `(0,5 + 0,4·tilt.x, 0,5 + 0,4·tilt.y)` del field (`at = 0,7`), con `tilt.x = clamp(gamma/30)`, `tilt.y = clamp((beta−45)/30)`; si nada, sin objetivo.

- **Malla de líneas (`mesh`)**: centro `mc` sigue al objetivo (en coordenadas del viewBox) con spring K 110 / C 11; amplitud `a` con spring K 60 / C 12 hacia `at·(1−z)·0,32·meshStrength` (se apaga durante el zoom). Cada punto de las líneas se desplaza hacia `mc` con `f = a·exp(−d²/(2r²))`, `r = 0,15·VW` (atracción gaussiana). Si `a < 0,002` no se recalcula. Implementación actual: reescribe el atributo `d` de cada `<path>` cada frame.
- **Fichas que miran**: parallax interno (`chip-in`) hacia `(mx, my)` = posición normalizada del objetivo respecto del centro del field, clamp ±1,3; profundidad `dep = (4 + (i mod 3)·4)·cs/44` px; spring K `36+14i` / C `9+0,6i`. Sin objetivo: vaivén idle `sin(now/900 + 1,7i)·0,25`. El "ojo" (`chip-eye`, punto azul 6 px) rota hacia el objetivo con suavizado exponencial tasa 10/s; sin objetivo mira a 0 rad (landscape) o π/2 (portrait).
- **Posición de fichas**: spring K 120 / C 16 hacia la formación; al cambiar de deporte se deslizan a la nueva formación.
- **Cursor-pelota** (solo `pointerType === 'mouse'` y puntero dentro): `root[data-ballcursor=on]` → `cursor: none !important` en todo el root. Pelota 22 px (fútbol blanca con parches #1E2124; básquet #E0782F con costuras) con spring K 520 / C 34; opacity hacia 1/0 con tasa 12/s; rotación `+= vx·dt·5,2`°. Estela: 5 puntos amarillos 10 px, cada uno sigue al anterior con tasa `30−3i`, escala `1−0,12i`, opacity `o·clamp(vel/900)·(0,42−0,07i)`.
- **Imanes en CTAs** (`data-fx="magnet"`, el `<a>` dentro de un `<span>`): si el puntero está a menos de `R = max(w,h)/2 + 46` px del centro del span → `translate(dx·0,22, dy·0,30)`, `rotate(dx/w·7°)`, `scale(1,04)`, suavizado tasa 12/s; la pelota crece a 1,35 y se dibuja en `lerp(puntero, centro, 0,45)`. Inactivo si su cap está oculto o si `late` tiene opacity < 0,5.
- **Touch**: sin pelota ni imanes; la malla y las fichas reaccionan al punto de toque durante 1,2 s.
- **Inclinación**: escucha `deviceorientation`; en iOS pide permiso con `DeviceOrientationEvent.requestPermission()` en el **primer `touchend`** de la página.

## 6. Selector de deporte
- `role="group" aria-label="Deporte"`, 2 `<button>` (Fútbol / Básquet) con `aria-pressed`. Activo: fondo #F2C230, texto #1E2124; inactivo: transparente, #F4F1EA. Contenedor con borde 1,5 px rgba(242,194,48,.6), radio 999 px, min-height 40 px.
- Al cambiar: el `g` de líneas nuevo se dibuja (dashoffset 1→0 en 900 ms, out) mientras el anterior se desvanece (opacity 1→0 lineal en 380 ms); las fichas migran a la nueva formación (spring); cambia la pelota del cursor. El copy no cambia. `root[data-sport]` refleja el deporte. Prop `sport` (default `futbol`), `meshStrength` 0–2 (default 1).

## 7. Tokens y tipografía

| Token | Hex | Uso |
|---|---|---|
| Carbón (fondo) | #2B2F33 | fondo, disco vs, avatares rival |
| Amarillo cancha | #F2C230 | líneas, eyebrow, acentos, botón activo, sello, foco |
| Azul CTA | #1F5FAE (hover #2569BE) | CTA primario, home, rival destacado, "Aceptó" |
| Texto claro | #F4F1EA | títulos, texto sobre carbón |
| Texto secundario claro | #D5D0C6 | párrafos |
| Texto tile | #BDB8AE | comunas no propias |
| Tinta | #1E2124 | texto sobre blanco/amarillo |
| Blanco | #FFFFFF | tarjetas, fichas titulares |
| Gris secundario | #5B6168 | texto secundario en tarjetas |
| Hueso | #E9E5DC | fichas de banca |
| Carbón claro | #383D42 | chips de detalle |
| Naranja básquet | #E0782F | solo pelota-cursor (fuera de SCRUM-49) |

- **Archivo** (Google Fonts, ejes `wdth 62–125`, `wght 500–900`): titulares 900 con `font-stretch:108%` (sello 110 %), nombres 800, "vs" 900 itálica. H1 `clamp(34px,5.4vw,74px)/.95`, H2 `clamp(30px,4.4vw,60px)/.98` (escena 4: `clamp(34px,5vw,68px)`), tracking −0,02em.
- **Instrument Sans** 400–700: cuerpo `clamp(15px,1.3vw,18px)/1.45`, eyebrow 13 px 600 mayúsculas tracking .08em, CTA 16 px 700 (alto 52 px, radio 12 px).
- Foco: `outline: 3px solid #F2C230; outline-offset: 3px` en `[data-cta]`, `[data-sport-btn]`, `[data-fx=prog]`.

## 8. Copy final (tal cual está en el prototipo)

- Header: **FÉNIX** · Fútbol | Básquet.
- Escena 1 — eyebrow "Fútbol y básquetbol amateur · Santiago" · H1 "Arma tu equipo. **Consigue partido.**" · "Junta a tu equipo, encuentra cancha en tu comuna y propón amistosos a otros equipos. Sin perseguir a nadie por WhatsApp." · CTAs "Crear cuenta" (`#crear-cuenta`) / "Ya tengo cuenta" (`#ingresar`). Ilustración: fichas MV (capitán, "C"), JP, CR, SA, TF; banca NB, DL, IP; 2 cupos "+"; "8/10 jugadores".
- Escena 2 — "02 — Encuentra rival cerca" · "Rivales que juegan en tus mismas comunas." · "Nada de cruzar Santiago: ves equipos con fecha libre cerca tuyo y cuántas comunas comparten contigo." ⚠️ ver hallazgo B1. Pins: "Tú · Halcones del Barrio"; "Deportivo Ñuñoa — 2 comunas en común"; "Los Tigres de La Florida — 1 comuna en común"; "Peñalolén United — 1 comuna en común"; "Unión Maipú — 0 comunas en común".
- Escena 3 — "03 — Propón el partido" · "Tú propones día, hora y cancha. El otro capitán acepta." · "Y tus jugadores ven al tiro cuándo y dónde juegan, sin preguntar por el grupo." Tarjetas: TU EQUIPO · HB · Halcones del Barrio · Providencia · 8/10 · "Propuesta enviada" | RIVAL · DÑ · Deportivo Ñuñoa · Ñuñoa · 10/10 · "Esperando respuesta…" → "Aceptó el partido ✓". Detalles: CANCHA "Parque Juan XXIII, Ñuñoa" · DÍA "Sábado 14 nov" · HORA "20:00 hrs".
- Escena 4 — "04 — Partido confirmado" · "Confirmado. **Ahora solo falta jugar.**" · sello "CONFIRMADO ✓" · "El capitán arma el partido en minutos. El jugador sabe cuándo, dónde y con quién juega." · mismos 2 CTAs.
- Nav: "01 Equipo · 02 Rival · 03 Partido · 04 Confirmado".
- **Copy corregido propuesto** (aplicar en SCRUM-67): ver B1, M4, M5, B-baja en la auditoría.

## 9. Movimiento reducido
- Se activa si `matchMedia('(prefers-reduced-motion: reduce)')` (escucha cambios en vivo), o `?reduced=1` (implementado en SCRUM-98: solo el valor `1`, leído de la URL de la página), o con poca altura (`max-height: 479px`, A3). La prop `reducedMotion` del prototipo no se portó: `HeroPizarra` no recibe props. **No se monta el motor**: sin track, sin sticky, sin cursor, sin listeners.
- Página estática de 4 secciones (`max-width 1200px`, grid `auto-fit minmax(min(100%,340px),1fr)`, gap 36 px, separadas por borde superior rgba(244,241,234,.1)):
  1. H1 + párrafo + CTAs | cancha estática 5:3 (borde amarillo, línea media, círculo "vs", 5 fichas, MV con anillo de capitán) + "8/10 jugadores · capitán: MV" + banca NB/DL/IP + 2 cupos. SCRUM-86: la formación estática es propia (JP 8/50 · CR 19/26 · SA 19/74 · MV 34/32 · TF 34/68, en % de ancho/alto; fichas 13 % y "vs" 17 % del ancho) para que ninguna ficha toque el "vs" ni otra ficha; no copia la del motor.
  2. H2 + párrafo | lista de 4 rivales (Deportivo Ñuñoa destacado con borde azul).
  3. H2 + párrafo | tarjetas Tu equipo — vs — Rival + 3 chips de detalle.
  4. H2 + párrafo + CTAs | 2 tarjetas ("Sáb 14 nov · 20:00" / "Aceptó el partido ✓") con sello CONFIRMADO rotado −8°.
- No incluye selector de deporte ni nav de escenas (correcto: no hay nada que navegar).

## 10. Notas para la implementación (SCRUM-67)
- Portar el motor como hook/efecto React con cleanup (`destroy()` ya existe); props `sport`, `meshStrength`, `reducedMotion`.
- Reemplazar `#crear-cuenta` / `#ingresar` por las rutas reales de registro y login.
- Los valores de esta spec son la referencia; las correcciones de la auditoría tienen prioridad sobre el prototipo.

---

# Auditoría UX

Severidad según la definición del agente: **Bloqueante** = el usuario no puede completar la tarea, hay un problema AA o el diseño promete algo que la app no hace. Contrastes calculados con la fórmula WCAG 2.x (luminancia relativa), mezclando alpha sobre el fondo real.

### Contrastes medidos

| Par (texto / fondo) | Ratio | AA |
|---|---|---|
| #F4F1EA / #2B2F33 (títulos, botón deporte inactivo) | 11,96 | ✔ |
| #F2C230 / #2B2F33 (eyebrow, acentos, foco) | 8,05 | ✔ |
| #D5D0C6 / #2B2F33 (párrafos) | 8,78 | ✔ |
| #BDB8AE / #2B2F33 (tiles de comuna) | 6,83 | ✔ (pero 9 px en mobile, ver A3) |
| #F4F1EA / tile propio (amarillo 16 % sobre carbón = #4B4733) | 8,28 | ✔ |
| #FFFFFF / #1F5FAE (CTA) · hover #2569BE | 6,35 · 5,46 | ✔ |
| #1E2124 / #F2C230 (botón activo, sello, etiqueta "Tú") | 9,66 | ✔ |
| #1E2124 / #FFFFFF (tarjetas) | 16,18 | ✔ |
| #5B6168 / #FFFFFF (secundario en tarjetas/pins) | 6,26 | ✔ |
| #1F5FAE / #FFFFFF ("2 comunas en común", "Aceptó") | 6,35 | ✔ |
| #F2C230 / #383D42 (label de detalle, 10 px) | 6,55 | ✔ |
| #F4F1EA / #383D42 (valor de detalle) | 9,73 | ✔ |
| #1E2124 / #E9E5DC (fichas de banca) | 12,87 | ✔ |
| Nav inactivo (opacity .62): texto #A8A7A4 / número #A68A31 sobre carbón | 5,61 / 4,05 | ✔ / ✘ (12 px; 4,05 < 4,5) |
| **Pins atenuados (opacity .45 desde p .43)**: nombre #1E2124→ / fondo blanco→ mezclados | **4,39** | ✘ (12 px bold no es "grande") |
| **Pins atenuados**: "N comunas en común" #5B6168 | **2,85** | ✘ |
| No-texto: borde CTA secundario rgba(244,241,234,.85) / carbón | 9,10 | ✔ (≥3) |
| No-texto: punto azul "home" #1F5FAE / carbón (con anillo #F4F1EA) | 2,12 (anillo 11,96) | ✔ por el anillo |
| No-texto: borde tile ajeno rgba(242,194,48,.3) / carbón | 2,00 | decorativo |
| Foco amarillo sobre carbón (offset 3 px) | 8,05 | ✔ |

### Hallazgos

| # | Sev. | Escena | Ley | Qué pasa (verificado) | Qué proponer |
|---|---|---|---|---|---|
| B1 | **Bloqueante** | 2 (y versión reducida) | Mental Model · honestidad (no prometer datos inexistentes) | "ves equipos con **fecha libre** cerca tuyo": la app no tiene disponibilidad de equipos ni canchas (SCRUM-24 aún no existe). | Cambiar a: **"Nada de cruzar Santiago: ves equipos que juegan en tus comunas y cuántas comparten contigo."** Aplicar en ambos ramales. |
| B2 | **Bloqueante** | 2 | Selective Attention · AA 1.4.3 | Desde p .43 los pins no destacados bajan a opacity .45: contraste 4,39 (nombre 12 px) y 2,85 ("N comunas en común" 11 px). | Atenuar solo el punto/borde, no el texto: dejar la tarjeta del pin a opacity 1 y reducir el énfasis con borde gris/escala .92; o bajar a opacity ≥ .8 (≥4,5 en ambos textos — re-medir). |
| B3 | **Bloqueante** | todas | AA 1.3.1 / 1.3.2 / 4.1.2 · Jakob | Lector de pantalla: el `area` no tiene `aria-hidden` → se leen 21 comunas, iniciales "MV, JP, CR…", "8/10", ambas tarjetas, "Esperando respuesta…" **y** "Aceptó el partido ✓" a la vez, y el sello. En cambio los caps 2–4 tienen `visibility:hidden` fuera de su rango → sus H2, párrafos y los CTAs finales **no existen** para AT si no se hace scroll. `aria-label` en `div` sin rol (cupos) es ignorado. | `aria-hidden="true"` en `area`, `trail` y `ball`; los 4 caps siempre en el árbol de accesibilidad (ocultar visualmente con opacity + `aria-hidden` solo al cap redundante, o añadir un bloque `sr-only` con el texto de las 4 escenas en orden). Quitar `aria-label` de los cupos. |
| B4 | **Bloqueante** | 4 | AA 2.4.7 / 2.4.11 · Fitts | Entre p ≈.745 y ≈.88 el cap 4 ya es `visible` pero `late` (CTAs) tiene opacity < .5: con Tab el foco cae en "Crear cuenta"/"Ya tengo cuenta" invisibles (verificado: el orden de tab no los salta). | Mientras `late` tenga opacity < .5, poner `inert` (o `tabindex=-1` + `aria-hidden`) en el contenedor `late`; o al recibir foco, hacer `scrollTo` a la parada 1 (p=1). |
| A1 | **Alta** | todas (desktop) | Jakob · Fitts · AA 2.5.x | Cursor personalizado: `cursor:none !important` en todo el root; la pelota llega con spring (K 520/C 34, retardo visible) y cerca de un CTA se dibuja **desplazada 45 % hacia el centro del botón** → el cursor no está donde está el clic. Anula cursores grandes/alto contraste del sistema y el cursor de texto. | Mantener siempre el cursor nativo. La pelota (si se conserva) es un acompañante decorativo **solo dentro del field**, sin ocultar el cursor, sin desplazarla por los imanes, desactivada en `(pointer: coarse)` y `(forced-colors: active)`. |
| A2 | **Alta** | todas (iOS) | Cognitive Bias (ético) · Flow | `DeviceOrientationEvent.requestPermission()` en el **primer toque de la página** (incluido tocar "Crear cuenta"): diálogo del sistema "acceso a movimiento y orientación" sin contexto, para un efecto decorativo. | Eliminar la petición de permiso. La inclinación solo si ya está concedida o en Android (sin permiso); si se quiere en iOS, un control explícito "Mover con el teléfono" fuera del camino del CTA. |
| A3 | **Alta** | 1–3 mobile (390, 320) y landscape 844×390 | Prägnanz · Proximity · AA 1.4.10 | Verificado en render: a 390 px las etiquetas de pins se superponen entre sí y tapan tiles (Unión Maipú sobre Normal/Central; Peñalolén United sobre La Cisterna/Macul; "Tú" sobre Pudahuel); tiles a 9 px con cortes "Pu-dahuel", "Ba-rne-chea". A 320×640 el contador "8/10" queda cortado por la izquierda, la banca choca con el nav y en escena 3 la fila de detalles queda debajo del nav. En 844×390 los CTAs de la escena 1 se montan sobre el nav. | Mobile < 760: mapa de 3 columnas centrado solo con las comunas cercanas (≤ 9 tiles) y pins como lista bajo el mapa o etiquetas abreviadas; fuente mínima de tile 11 px. Reservar la altura del nav en `area` (h − 64) y ocultar el contador si no cabe. Altura < 480 px (landscape): usar la versión estática (misma que reduced) o desactivar el sticky. |
| A4 | **Alta** | todo el recorrido (mobile) | Paradox of the Active User · Serial Position · Goal-Gradient | 520vh = ~4,2 pantallas de swipe (≈3 545 px en 390×844) antes de llegar al resto de la landing; el CTA desaparece entre p .20 y .88 (~2,8 pantallas sin CTA visible). | Mobile: track 360–400vh. CTA primario fijo (sticky inferior, ≥ 48 px, zona del pulgar) visible en escenas 2–3, o mantener "Crear cuenta" en el header. Añadir "Saltar intro" accesible al inicio del track. |
| M1 | Media | todas | Doherty · rendimiento (60 fps) | Fuera de transform/opacity: la malla reescribe el atributo `d` de todos los `<path>` (cientos de puntos) **cada frame** mientras hay puntero; `stroke-dashoffset` (intro, cambio de deporte, línea al rival); `visibility`, `textContent`. Lecturas forzadas de layout cada frame: escribe `field.style.transform` y luego lee `field.getBoundingClientRect()`; en cada imán lee `parentElement.getBoundingClientRect()` tras escribir transforms. El loop corre siempre (incluso sin cambios, fuera de vista y en pestaña oculta a ~30 fps vía setTimeout). | Calcular el rect del field desde `L` y `z` (sin leer el DOM); cachear rects de imanes en scroll/resize. Malla en `<canvas>` o limitar a 30 fps y a cuando el puntero se mueve. Pausar el loop con `IntersectionObserver` (track fuera de vista) y `visibilitychange`; dormir cuando P está quieto y no hay springs activos. |
| M2 | Media | 2, 1 | AA 2.2.2 (Pausar) · Selective Attention | Movimiento perpetuo sin control para quien no tiene activado reduced-motion: vaivén idle de fichas y anillo pulsante del rival en loop infinito. | Detener el vaivén tras 5 s sin puntero; anillo con 3 ciclos y quieto. (Con reduced-motion ya no ocurre.) |
| M3 | Media | 4 (pico) | Peak-End | En el momento pico el sello CONFIRMADO tapa el nombre y el escudo del rival y parte de "Providencia · 8/10" (verificado en 1280 y 390). | Sello por encima de las tarjetas (en el eje del vs, `y = fc.y − ch/2 − 8`) o más chico (escala final .8); que ambos nombres queden legibles. Cambiar "Propuesta enviada" de la tarjeta A a "Partido confirmado" con el mismo crossfade .79–.81. |
| M4 | Media | 1, 3 | Mental Model · honestidad | "8/10 jugadores", "10/10" y el cupo "Cupo libre: invitar jugador" sugieren un plantel con cupo máximo y una invitación; la app agrega jugadores **ya registrados por email** y no tiene cupo ni invitaciones a no registrados. | Contador "8 jugadores" (sin denominador) y cupo "+" con texto "Agrega jugadores con su correo" (o sin texto). Tarjetas: "Providencia · 8 jugadores". |
| M5 | Media | 2 | Mental Model · honestidad | El rival "Unión Maipú — 0 comunas en común" aparece como sugerido; las sugerencias son por comunas en común. | Reemplazar por un rival con 1 comuna en común (o eliminar el pin; 3 pins bastan — Miller). |
| M6 | Media | 1 → 4 | Jakob | Las paradas del nav caen a mitad de animación: en .47 la línea al rival está al ~74 %; en .73 el detalle "HORA" está a medias. | STOPS `[0, .495, .79, 1]` (o adelantar las animaciones para que terminen antes de cada parada). |
| L1 | Baja | 3 | Mental Model | "Y tus jugadores ven al tiro…": es cierto **dentro de la app** (los miembros ven los partidos de su equipo, AC-03 de SCRUM-17), pero no hay notificaciones fuera de la app; "al tiro" sugiere aviso. | "Y tus jugadores ven en Fénix cuándo y dónde juegan, sin preguntar por el grupo." |
| L2 | Baja | 1 | Cognitive Bias (ético) | "Sin perseguir a nadie por WhatsApp": sin notificaciones, el rival responde cuando entra a la app. Aceptable como intención, pero roza la sobrepromesa. | Mantener, o "Sin cadenas eternas por WhatsApp." (decisión founder). |
| L3 | Baja | 3–4 | Mental Model | Fecha fija "Sábado 14 nov" envejece con el tiempo. | Usar "Este sábado" o calcular el próximo sábado en runtime. |
| L4 | Baja | header | AA 2.5.3 · Jakob | `aria-label="Básquetbol"` vs texto visible "Básquet" (contiene la etiqueta visible, aceptable); el selector cambia solo la ilustración y no lo explica. | Quitar los `aria-label` (el texto visible basta) y agregar `aria-describedby` "Cambia la ilustración". |
| L5 | Baja | nav | AA 1.4.3 | Número de escena inactivo #F2C230 a opacity .62 = 4,05 (12 px). | Opacity inactiva .75 o número en #F4F1EA. |
| L6 | Baja | — | AC-3 SCRUM-66 (tokens) | Colores fuera de SCRUM-49: #E0782F (pelota básquet), #383D42, #E9E5DC, #2569BE, #BDB8AE, #5B6168. | Registrarlos como tokens derivados en SCRUM-49 o sustituirlos. |

**Resumen:** 4 Bloqueantes, 4 Altas, 6 Medias, 6 Bajas (20).

**Lo que está bien (mantener):** versión reduced-motion completa y reactiva al cambio de preferencia; Peak-End bien diseñado (vs → choque → sello → salto de avatares → CTA final); un solo azul de acción por vista (Von Restorff); `aria-pressed` en el selector y `aria-current` en el nav; nav con `<button>` ≥ 44 px y foco visible; CTAs de 52 px; contraste AA en todos los textos principales; sin scroll horizontal a 320 px.

### Requiere backend
- Disponibilidad / "fecha libre" de equipos y canchas → SCRUM-24 (horarios) antes de volver a prometerlo en la landing.
- Invitación por correo a no registrados y notificaciones fuera de la app → no mencionarlas hasta que existan.

### Cómo medir
1. CTR de "Crear cuenta" (hero vs. escena 4) y % de sesiones que llegan a p ≥ .85.
2. Tasa de rebote en mobile antes de p = .25.
3. INP / frames perdidos (Web Vitals) en Android gama media durante el scroll del hero.
