# SPEC — Cerrar el MVP (SCRUM-192)

Fecha: 2026-11-16 · Dirección visual: Pizarra (D6) · Aprobado por el dueño en el chat con el PfM.
Diseño fuente: lienzo de Claude Design "Fénix · Pantallas faltantes del MVP",
https://claude.ai/artifact/FmMgcRq1dTggBUxHQUdhng (16 artboards de 390×844).

Este archivo debe copiarse al repo del frontend en `design-snapshots/SCRUM-192/SPEC.md` (§10) con el
primer PR de la épica.

## Tokens
Los de `src/styles/pizarraTokens.css`: carbón `#2b2f33`, carbón claro `#383d42`, tinta `#1e2124`,
amarillo `#f2c230`, texto `#f4f1ea`, texto-2 `#d5d0c6`, tile `#bdb8ae`, hueso `#e9e5dc`, naranja
`#e0782f`, gris `#5b6168`, azul `#1f5fae`. Títulos en Archivo 800/900 en mayúsculas; texto en
Instrument Sans. Botón primario amarillo con texto tinta; secundario con borde texto. Objetivos
táctiles ≥ 44 px. Usar los componentes de SCRUM-179 (shadcn/ui + Base UI con tema Pizarra) donde
existan.

## Fila 1 · Invitación por enlace (SCRUM-193 BE, SCRUM-194 FE)
| Artboard | Pantalla | Contenido |
|---|---|---|
| `Main` | Capitán · "Suma a tu gente" | Plantel con cupos (fichas y cupos punteados), enlace visible, "Compartir por WhatsApp", "Copiar enlace", "Vence en 7 días o cuando se llenen los N cupos", lista "Entraron por el enlace", "Anular este enlace y crear uno nuevo" |
| `Invitacion` | Invitado · `/i/:token` | Escudo, "<Capitán> te invita a jugar en <Equipo>", deporte, comuna, plantel, próximo partido, "Unirme al equipo", "Ya tengo cuenta", nota de privacidad |
| `Invitacion-Vencida` | Enlace no disponible | Sello "Enlace vencido", explicación, equipo y capitán, "Crear mi propio equipo", "Ir al inicio" |

Decisiones: sin correo; un enlace activo por equipo; vence a los 7 días o al llenarse los cupos; el
capitán puede anularlo.

## Fila 2 · Notificaciones (SCRUM-195 BE, SCRUM-196 FE)
| Artboard | Pantalla | Contenido |
|---|---|---|
| `Notif-Muro` | Muro con campana | Campana arriba a la derecha con contador; aviso emergente amarillo "¡Te desafiaron!" con "Ver" |
| `Avisos` | Lista `/notificaciones` | "← Muro", "Marcar leídas", filtros Todas / Partidos / Muro / Equipo, secciones "Nuevas · N" y "Anteriores", filas con icono, texto, hora y punto de sin leer; botón en las que piden acción |
| `Avisos-Vacio` | Sin notificaciones | "Estás al día" y "Volver al muro" |

Decisiones: son notificaciones colgadas del muro, sin pestaña propia; el contador de cada filtro va en
un círculo separado del texto y los filtros no se parten (fila deslizable); los "¡Vamos!" se agrupan
("Camila y 6 más"); el aviso emergente solo sale para desafíos y respuestas.

Tipos: desafío recibido, desafío aceptado, desafío rechazado, comentario en tu publicación, "¡Vamos!"
en tu publicación, jugador se unió, falta el resultado, resultado confirmado, resultado en disputa.

## Fila 3 · Cierre del partido (SCRUM-197 BE, SCRUM-198 FE)
| Artboard | Pantalla | Contenido |
|---|---|---|
| `Cierre-Resultado` | Cargar el resultado | Marcador por equipo con − y +, "Enviar resultado N – M", "El partido no se jugó" |
| `Cierre-Espera` | Esperando al rival | Marcador enviado, 3 pasos, "Avisarle por WhatsApp", "Corregir mi marcador" |
| `Cierre-Cartel` | Resultado confirmado | Cartel con sello "Confirmado", cara a cara, "Pedir la revancha", "Compartir cartel", "Publicar en el muro" |
| `Cierre-Disputa` | Marcadores distintos | Mi marcador y el del rival, "Aceptar N – M", "Corregir mi marcador", contacto |

Decisiones: el resultado vale solo si ambos capitanes cargan el mismo marcador; si no, "En disputa" y
no cuenta para el historial (D3 de SCRUM-148, opción c). La revancha precarga rival y cancha.

## Fila 4 · Cambios en el muro (SCRUM-196, SCRUM-199, SCRUM-200)
| Artboard | Pantalla | Tarjeta |
|---|---|---|
| `Muro-Resultado` | Publicación con el resultado adjunto | SCRUM-199 |
| `Muro-Publicacion` | Publicación abierta desde una notificación, comentario resaltado | SCRUM-196 |
| `Muro-Falta-Resultado` | Franja fija "Falta el resultado" sobre el dock "Lanzar desafío" (forma cambiada por SCRUM-205, ver abajo) | SCRUM-199, SCRUM-205 |
| `Muro-Bienvenida` | "Ya eres de <equipo>" y publicación "se unió" (opcional) | SCRUM-200 |

### `Muro-Falta-Resultado` · forma vigente (SCRUM-205)
Cambio de forma aprobado por el dueño (DECISIÓN en SCRUM-205, comentario 10796), alternativa A de la
propuesta UX (comentario 10795). Reemplaza a la "tarjeta naranja sobre Tu próximo partido", que
aparecía después del primer pintado y desplazaba el muro (CLS) y además usaba naranja en texto
(4.42:1, bajo AA). **Textos, estados y destino no cambian.**

- **Dónde:** franja `position: fixed` apoyada sobre el dock "Lanzar desafío", con su ancho
  (mobile: 100 % menos 16 px por lado; desktop: centrada a 560 px). No va en la rejilla del muro.
- **Entrada:** sube desde detrás del dock con `translateY` + `opacity` en 200 ms; con
  `prefers-reduced-motion`, sin animación. Aparece cuando llega `GET /api/matches?pendingResult=true`,
  aunque sea tarde, sin mover nada (no ocupa lugar en el flujo). El muro se pinta sin esperarla.
- **Contenido:** antetítulo `PENDING_RESULT_TITLES[status]` en `--pz-amarillo` + "· y N más" en
  texto-2; "Equipo A vs Equipo B" y "Se jugó el …" (con wrap, sin truncar); botón secundario
  `PENDING_RESULT_CTA[status]` ("Cargar resultado" / "Revisar") a `/partidos/:id/resultado`; X
  "Ahora no" de 44 px. Sin el VS de escudos. Borde superior punteado naranja (el naranja solo en el
  borde; con `forced-colors`, `CanvasText`).
- **Estados:** `PENDING` "Falta el resultado" · `WAITING_ME` "El rival ya cargó: confirma" ·
  `DISPUTED` "Los marcadores no coinciden". `WAITING_RIVAL`, `PLAYED`, `NOT_PLAYED`, error o sin
  respuesta: no hay franja (queda la campana). Un 401 cierra la sesión.
- **Accesibilidad:** no toma el foco; se anuncia una vez por `role="status"`; en el DOM va después
  del contenido y antes del dock (tabulación: contenido → franja → "Lanzar desafío");
  `scroll-padding-bottom` = dock + franja para que nada con foco quede tapado (WCAG 2.4.11).
- **Composer:** si el foco está en el texto del composer (por ejemplo al llegar desde el cartel con
  `/muro?resultado=`), la franja espera a que salga de ahí para no tapar lo que se escribe.
- **"Ahora no":** la oculta solo por la sesión del navegador para ese partido (`sessionStorage`, por
  usuario y partido, solo un flag) y lleva el foco a "Lanzar desafío"; si hay más pendientes, muestra
  el siguiente con "y N más" recalculado. En una sesión nueva vuelve.

## Notas
- Los nombres, equipos y `fenix.app/i/…` del lienzo son de ejemplo.
- Las pantallas no se verificaron en navegador al diseñarlas: QA valida a 390 px y desktop.
- Fuera de alcance: correo, push del sistema, fotos, ranking, reglas de la pichanga, camarín, "Falta uno".
