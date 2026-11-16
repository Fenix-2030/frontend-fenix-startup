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
| `Muro-Falta-Resultado` | Tarjeta naranja "Falta el resultado" sobre "Tu próximo partido" | SCRUM-199 |
| `Muro-Bienvenida` | "Ya eres de <equipo>" y publicación "se unió" (opcional) | SCRUM-200 |

## Notas
- Los nombres, equipos y `fenix.app/i/…` del lienzo son de ejemplo.
- Las pantallas no se verificaron en navegador al diseñarlas: QA valida a 390 px y desktop.
- Fuera de alcance: correo, push del sistema, fotos, ranking, reglas de la pichanga, camarín, "Falta uno".
