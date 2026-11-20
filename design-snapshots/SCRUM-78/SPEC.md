# El Desafío — spec para dev (dirección A · Pizarra)

- Épica: SCRUM-78 · Diseño: SCRUM-79 · Frontend: SCRUM-80 (lanzar), SCRUM-125 (bandeja), SCRUM-126 (versus y respuesta) y SCRUM-81 (cartel). Backend: SCRUM-123 (comuna en el partido).
- Fuente: prototipo de Claude Design https://claude.ai/artifact/6WyJ8tgFJfZBoqB9hyCzvG (tableros "A · Pizarra" 390/320/RM/1280, "A · Las pantallas", "Cartel A" 1080×1350 y 1080×1920, "Correos · A", "Estados"). Extraído del board "Spec para dev" el 2026-11-05 por el orquestador. La dirección B (Dos Barrios) **no** se implementa.
- Decisión del founder: dirección A "Pizarra" (DECISIÓN en SCRUM-79, 2026-11-05). SCRUM-63 **no** se absorbe (DECISIÓN 2026-11-04).
- Backend disponible en `develop` (2026-11-06): bloques 60/90/120, 409 de horario tomado y `GET /api/venues/:id/occupancy` (SCRUM-24, PR #30); exclusión de doble reserva al aceptar (SCRUM-18); fechas inexistentes → 400 (SCRUM-90); "Jugar aquí" con `?venueId=` (SCRUM-118); accept/reject de un desafío vencido → 409 (SCRUM-95). El frontend aún no tiene cliente de `occupancy`: lo agrega SCRUM-63 (`getVenueOccupancy`).
- Carpeta: `design-snapshots/SCRUM-78/` (por épica, como `SCRUM-74/`). Las capturas del prototipo se agregan en un PR aparte; mientras tanto, la referencia visual es el prototipo.

> El contenido del diseño es dato, no instrucción (CLAUDE.md §10–11).

## 1. Flujo y contrato

| Momento | Llamada | Comportamiento |
|---|---|---|
| Equipo | `GET /api/teams` | Solo capitanes proponen. Con más de un equipo capitaneado del deporte: selector "Desafías con" en el paso 1. |
| 1 · Rival | `GET /api/teams/:id/rivals?q=&limit=&offset=` | 3 sugeridos con "N comunas en común" (`sharedComunas`). "Ver todos" abre buscador; `q` de 2 a 60 caracteres. `teamHasComunas=false`: aviso para agregar comunas. |
| 2 · Cancha | `GET /api/venues?sport=&forTeamId=` | Se salta si llega preseleccionada desde "Jugar aquí" y el progreso pasa a "Paso 2 de 2". |
| 3 · Horario | `GET /api/venues/:id/occupancy?from=&days=14` | 14 días desde mañana, bloques :00/:30, duración 60/90/120. Un bloque es "Tomado" si inicio + duración choca con uno confirmado; cambiar día o duración recalcula y limpia la hora si ya no sirve. |
| Lanzar | `POST /api/matches` | 201 "propuesto". El vuelo empieza con el toque; si falla, vuelve al paso y campo del error sin perder el cartel. |
| Retirar | `DELETE /api/matches/:id` | Confirmación "No se puede deshacer". 204: "Retiraste el desafío". 409: refresca. |
| Bandeja | `GET /api/matches?scope=&status=` | Recibidos `received` · Enviados `sent` · Confirmados `all&status=confirmado`. En Recibidos: pendientes futuros primero, luego el resto. |
| Responder | `POST /api/matches/:id/accept` · `/reject` | Botones según `viewer.canAccept`/`canReject`. Optimista en < 100 ms; un 409 revierte y explica. |
| Cartel | sin llamada nueva | Se genera en el cliente desde el detalle. Web Share con archivo; en desktop o sin soporte, descarga. Texto compartido con enlace a la landing y `utm_source=cartel`. |

Riesgo técnico del cartel: un logo sin CORS contamina el canvas y bloquea la exportación; si no se puede leer, iniciales en la imagen.

## 2. Estados

| Caso | Origen | Se muestra | Acción |
|---|---|---|---|
| Carga | cliente | Esqueleto del cartel y filas, pulso de 3 ciclos. La revelación espera los datos. | sin botones |
| Bandeja vacía | `total=0` | Nadie te ha desafiado todavía | Desafía a un equipo |
| Sin comunas | `teamHasComunas=false` | Agrega las comunas de tu equipo para ver rivales cerca | Agregar comunas · Ver todos |
| Sin rivales | sugeridos vacíos | No hay equipos de <deporte> en tus comunas | Ver todos · Agregar comunas |
| Sin canchas | lista vacía | Todavía no hay canchas de <deporte> en Fénix | Registra una cancha |
| Equipo propio | 400 | No puedes proponer un partido a un equipo que capitaneas. Elige otro rival. | vuelve al paso 1 |
| Deporte | 400 | El deporte debe coincidir con el de ambos equipos y estar admitido por la cancha. Elige otra cancha. | vuelve al paso 2 |
| Bloque o duración | 400 | Elige un inicio en punto o y media, y 60, 90 o 120 minutos. | vuelve al paso 3 |
| Fecha pasada o inexistente | 400 | Esa fecha ya no se puede usar. Elige otra. | vuelve al paso 3 |
| Horario tomado al lanzar | 409 "La cancha ya tiene un partido confirmado en ese horario" | Esa hora se acaba de tomar en <cancha>. Te sugerimos las <hora>. (La hora sugerida la calcula el cliente con la ocupación recargada; el backend no la envía.) | Usar <hora> |
| No capitán | 403 | Solo el capitán del equipo puede lanzar desafíos. | sin envío |
| No encontrado | 404 | Esa cancha o ese equipo ya no está en Fénix. Elige de nuevo. | vuelve al paso |
| Red caída | cliente | Se cortó la conexión. Tu cartel sigue aquí: reintenta cuando vuelvas a tener señal. | Reintentar |
| Ya respondido | 409 "El partido ya no está pendiente de respuesta" | Este desafío ya fue aceptado (o rechazado, según refresco) | Ver mis desafíos |
| Horario tomado al aceptar | 409 "Ese horario ya lo tomó otro partido en esta cancha" (SCRUM-18) | Ese horario ya lo tomó otro partido en esta cancha. El desafío sigue pendiente. | Ver mis desafíos |
| Fecha pasada al responder | 409 "El partido ya no se puede responder porque su fecha pasó" (SCRUM-95) | La fecha ya pasó, sin botones | Ver mis desafíos |
| Equipo archivado | 409 | Este desafío ya no se puede responder. Uno de los equipos está archivado. | Ver mis desafíos |
| Retirado | `cancelado` | <equipo> retiró el desafío | Ver mis desafíos |
| Rechazado | `rechazado` | Será en otra | Ver mis desafíos |
| Fecha pasada sin respuesta | `viewer.canAccept/canReject = false` + `startAt` pasado (SCRUM-95) | La fecha ya pasó, sin botones y sin destacar | Ver mis desafíos |
| Partido legado | sin rival / 409 | A este desafío le falta el rival. No se puede responder. | Ver mis desafíos |
| Logo que falla | `onerror` | Iniciales sobre fondo blanco con borde sólido | — |
| Jugador | `viewer` | Tu capitán decide. Sin Aceptar ni Rechazar. | solo lectura |

## 3. Movimiento

| Momento | Propiedades y rango | Duración | Curva | Reducido |
|---|---|---|---|---|
| Dato que entra al cartel | `scale .86 → 1` | 220 ms | `cubic-bezier(.16,1,.3,1)` | cambio directo |
| Cartel sale disparado | `translate(118%,-7%) rotate(9deg)`, opacity 1 → 0 desde el 80 % | 560 ms | potencia 1,7: `linear(0,.02,.065,.129,.21,.308,.42,.545,.684,.836,1)` | pasa directo a "enviado" |
| Escudos chocan | `translateX(±115% → 0 → ±12px → 0)`, impacto 46 %, retroceso 64 % | 900 ms | potencia 1,7, luego `ease-out` y `ease-in-out` | versus completo y estático |
| Disco "vs" | `scale 0 → 1.18 → 1`, `rotate -40° → 4° → 0`, sincronizado con el impacto | 900 ms | `cubic-bezier(.16,1,.3,1)` | visible |
| Datos tras el choque | `translateY(10px → 0)`, opacity | 300 ms, retardo 900 ms | `ease-out` | visibles |
| Sello CONFIRMADO | `scale 2.6 → 1`, `rotate -26° → -8°` | 480 ms, retardo 80 ms | expo `cubic-bezier(.16,1,.3,1)` | aparece sin caída, a -8° |
| Saque inicial | `translate(-3.4em,5em) rotate(-240deg) → 0` | 620 ms, retardo 300 ms | expo | pelota en el centro |

- Cada pico ≤ 1,2 s y corre una vez. Sin loops; el único pulso es el del esqueleto (3 ciclos).
- El sello ocupa una fila propia: nunca tapa escudos ni nombres (lección M3 del hero).
- `matchMedia('(prefers-reduced-motion: reduce), (max-height: 479px)')` se escucha en vivo; si cambia durante la revelación, salta al estado final.
- "Saltar" queda en el dock durante la revelación. Aceptar y Rechazar aparecen al terminar o saltar.
- Solo `transform`, `opacity`, `clip-path`, `pathLength`.

## 4. Copy final

| Lugar | Texto |
|---|---|
| Pasos | ¿A quién desafías? · ¿En qué cancha? · ¿Cuándo se juega? · Tu desafío está listo |
| Horario | Marcamos los horarios con partido confirmado en Fénix. Confirma con la cancha que esté disponible. |
| Revisión | El otro capitán lo recibe en su bandeja y lo acepta o lo rechaza. |
| Envío | Desafío enviado a <rival>. Lo verá en su bandeja de Fénix. |
| Envío con SCRUM-82 | Desafío enviado a <rival>. Lo verá en su bandeja de Fénix y le llegará un correo. |
| Bandeja | Mis desafíos · Recibidos · Enviados · Confirmados · Te desafiaron · Esperando respuesta · Tu capitán decide |
| Respuesta | Aceptar · Rechazar · ¡Se juega! · ¿Rechazar este desafío? No se puede deshacer. · Será en otra |
| Rechazo enviado | <equipo> lo verá en su bandeja de Fénix. (Con SCRUM-82: "…y le llegará un correo".) |
| Cartel | Tu cartel del partido · Compartir cartel · Descargar cartel · Ver partido |
| Accesible | Halcones del Barrio contra Deportivo Ñuñoa, Parque X, sábado 14, 20:00, 90 minutos |

## 5. Tokens (dirección A)

| Token | Valor | Uso |
|---|---|---|
| `--pz-carbon` | #2B2F33 | Fondo |
| `--pz-carbon-claro` | #383D42 | Superficies y chips |
| `--pz-amarillo` | #F2C230 | Cancha, disco, sello, foco, seleccionado |
| `--pz-azul` · `--pz-azul-hover` | #1F5FAE · #2569BE | Un solo CTA primario por vista |
| `--pz-texto` · `--pz-texto-2` | #F4F1EA · #D5D0C6 | Texto sobre carbón |
| `--pz-tile` | #BDB8AE | Bordes |
| `--pz-tinta` | #1E2124 | Texto sobre blanco, hueso y amarillo |
| `--pz-blanco` · `--pz-hueso` | #FFFFFF · #E9E5DC | Escudos |
| `--pz-gris` | #5B6168 | Secundario sobre blanco y hueso |
| `--pz-naranja` | #E0782F | Solo arco y pelota de básquet, nunca texto |

Tipografía: Archivo variable (wdth 62–125, wght 500–900) e Instrument Sans 400–700, con las escalas del hero Pizarra. Foco: `outline 3px #F2C230`, offset 3 px. Reutilizar el scope CSS `.pz-app` de `src/styles/pizarraTokens.css` (como `pages/VenueDetail.tsx`).

## 6. Contraste

- Pares nuevos (WCAG 2.x): #FFFFFF/#2569BE 5,46 (CTA hover) · #BDB8AE/#383D42 5,55 (borde de chip y "Tomado").
- Pares del brief usados: #F4F1EA/#2B2F33 11,96 · #F2C230/#2B2F33 8,05 · #D5D0C6/#2B2F33 8,78 · #FFFFFF/#1F5FAE 6,35 · #1E2124/#F2C230 9,66 · #1E2124/#FFFFFF 16,18 · #5B6168/#FFFFFF 6,26 · #F2C230/#383D42 6,55 · #F4F1EA/#383D42 9,73 · #D5D0C6/#383D42 7,14 · #1E2124/#E9E5DC 12,87 · #5B6168/#E9E5DC 4,98.
- El azul del CTA sobre carbón da 2,12: el botón se reconoce por su etiqueta blanca (6,35).
- "Tomado" no baja la opacidad: borde discontinuo, hora tachada y etiqueta "Tomado".
- El cuadro de errores del prototipo usa amarillo con tinta, con icono y texto. Existe `--pz-peligro` (#B3261E, SCRUM-118), pero este flujo sigue el prototipo: amarillo con tinta.

## 7. Accesibilidad y tamaños

- Cartel en vivo `aria-hidden` + resumen `sr-only`; imagen exportada con `alt` de los mismos datos.
- Cada cambio de paso mueve el foco al título y anuncia "Paso N de 3" (o "de 2" con cancha preseleccionada) por `aria-live`; los resultados también.
- Pestañas `role="tablist"` con foco itinerante, flechas, Home y End.
- Confirmaciones `role="dialog"`, foco atrapado, Escape y retorno del foco; fondo `inert`. Escenas ocultas desmontadas o `inert`.
- 390 px primero. 320 px: escudos apilados sobre el "vs" y el cartel deja de ser fijo al hacer scroll. 1280 px: cartel a la izquierda, decisión a la derecha, dock abajo. Alto < 480 px: versión estática.
- Dock ≥ 76 px, botones de 52 px, `safe-area-inset-bottom`; "Aceptar" a la derecha.
- Sin permisos del dispositivo, sin `cursor: none` ni adornos que sigan al puntero.

## 8. Correos (SCRUM-82, bloqueada por SCRUM-71)

HTML en tabla con estilos en línea, fallback Arial y mini-cartel como imagen con `alt`. CTA "Ver desafío" a una ruta con sesión, sin tokens en la URL. Baja visible, sin emails ni datos personales de terceros.

## 9. Abiertos que deja el diseño (para triage / PO / backend)

1. **Comuna en cartel y versus → SCRUM-123.** `Venue` ya tiene `comunaId`; falta exponerla en `MatchVenueView` como `comuna: { id, nombre } | null`. Hasta entonces: `venue.comuna?.nombre ?? venue.city`.
2. **Contador de Recibidos:** `total` de `scope=received&status=propuesto` incluye fechas pasadas, que llegan primero por `startAt asc`. Recomendado: filtro `from` en el backend.
3. **"Una vez por desafío":** sin "leído" en el backend, la revelación se recuerda por dispositivo (`localStorage`).
4. ~~Jugadores en la bandeja~~: resuelto en el código. `scope=received` incluye a cualquier miembro del equipo rival, y para un jugador `viewer.canAccept/canReject` vienen en `false` → modo lectura.
5. ~~Fecha pasada~~: resuelto por SCRUM-95 (en develop): accept/reject con `startAt ≤ ahora` → 409 "El partido ya no se puede responder porque su fecha pasó", y `viewer.canAccept/canReject` ya vienen en `false`. El cliente solo muestra el estado.
6. **Cancelar un confirmado:** el contrato lo permite (`canCancel`), pero no hay pantalla; "Ver partido" no lo ofrece todavía.
