# SPEC — Muro de inicio (SCRUM-169) · Pizarra (D6)

Fuente: prototipo de Claude Design "Fénix Muro – Inicio" (artifact EcfScHsNKhZ6LzCQ1yqSdy), aprobado por el dueño el 2026-11-12. Este spec es la fuente para el frontend; el link solo no alcanza (§10). **Sin fotos en v1.**

## Ruta y navegación
- Ruta protegida `/muro`. Un usuario con sesión que entra a `/` (o termina el login) aterriza en `/muro`. La landing pública sin sesión no cambia.
- Agregar "Muro" como primer ítem de la navegación existente de la app (no rehacer el header). Item activo: texto `#F2C230` + subrayado inset 3 px.

## Layout (mobile-first)
- Fondo `#2B2F33`, texto `#F4F1EA`, tarjetas `#383D42` con borde `1px rgba(189,184,174,.28)`, radio 14 px. Acento `#F2C230`. Texto secundario `#D5D0C6`. Usar los tokens `--pz-*` existentes cuando cubran estos valores.
- Tipos: Archivo (títulos, 900, font-stretch ~108 %) e Instrument Sans (cuerpo).
- Contenedor max 1120 px, padding 16 px. Desktop: columna muro (flex 999 1 560px, max 680) + aside (flex 1 1 300px). Mobile: una columna, el aside va **debajo** del muro... excepto "Tu próximo partido", que en mobile va **arriba** del composer.
- Padding inferior 96 px por el CTA fijo.

## Bloques
1. **Saludo:** eyebrow mayúsculas 13 px `#F2C230` "Muro · <comunas del usuario unidas con coma y 'y'>" (si no tiene comunas: "Muro"). H1 Archivo 900 `clamp(32px,4.6vw,56px)`: "Hola, <nombre>. <span acento>Esto pasa en tu cancha.</span>"
2. **Composer** (form): avatar con inicial, textarea con label oculto "Escribe una publicación", placeholder "¿Qué pasó en la cancha?", contador 0/500 visible al acercarse al límite. Fila inferior: select "Para" con las opciones *Comuna: <nombre>* por cada comuna del usuario y *Equipo: <nombre>* por cada equipo no archivado; opcional selector "Adjuntar partido" con sus próximos partidos confirmados o propuestos; botón "Publicar" (borde 2 px claro, deshabilitado si vacío o sin destino). Sin comunas ni equipos → el composer muestra "Para publicar, elige tus comunas o únete a un equipo" con link a perfil/equipos.
   - Error 422 `OFFENSIVE_CONTENT`: mensaje inline bajo el textarea (role="alert"), **el borrador se conserva**, foco al textarea.
   - Publicación exitosa: entra arriba del feed con animación `pz-in` (respeta `prefers-reduced-motion`) y se limpia el borrador.
3. **Filtros:** grupo "Filtrar el muro" con botones `aria-pressed`: Todo / Mi equipo / Mis comunas (→ `filter=all|team|comunas`). Activo: fondo `#F2C230`, texto `#1E2124`.
4. **Publicación** (`article aria-label="Publicación de <autor>"`): avatar con iniciales (amarillo si es mía, `#E9E5DC` si no), autor 700 + "· <Equipo X>" o "· <Comuna>" según audiencia, tiempo relativo ("ahora", "hace 20 min", "ayer"...). Menú "···" (Más opciones) **solo si `canDelete`**, con "Borrar publicación" + confirmación.
   - Cuerpo 16 px, `white-space: pre-line`. **Texto plano, nunca HTML.**
   - Si `match`: tarjeta versus (escudos con iniciales del equipo, círculo "vs" amarillo, nombres, línea "<día> · <hora> · <cancha>" en hora de Chile). Sello rotado -6° "CONFIRMADO ✓" solo si `status = confirmado`; si propuesto: sello "POR CONFIRMAR" en contorno; cancelado/rechazado: sin sello y texto atenuado.
   - Acciones: "¡Vamos! · N" (`aria-pressed`, estrella rellena amarilla cuando activo) y "Comentar" / "1 comentario" / "N comentarios" (`aria-expanded`).
   - Comentarios desplegables (fondo `#2B2F33`): lista (burbuja `#383D42`), "Ver más" si `nextCursor`, form con input "Escribe un comentario…" + "Enviar". Mismo manejo de 422. Borrar comentario si `canDelete`.
5. **Feed:** paginado con "Cargar más" (o intersection observer) usando `nextCursor`. Estados: carga (3 esqueletos), vacío ("Muro tranquilo por ahora." / "Publica algo y que tu equipo se entere primero." en caja con borde discontinuo), error (mensaje + "Reintentar").
6. **Aside:** "Tu próximo partido" con el próximo partido del usuario (endpoint existente de partidos; si no hay: "Sin partidos agendados" + link a lanzar desafío). Sin contador de confirmados (no existe en la API). Accesos rápidos (Mis equipos, Canchas, Partidos) en grid de 3. Caja de reglas: **"Se comenta como en la cancha."** / "Con respeto y sin funar a nadie. Lo que publicas lo ven solo tus comunas o tu equipo."
7. **CTA fijo inferior:** "Lanzar desafío", fondo `#1F5FAE`, alto 52 px, max 560 px centrado; navega al flujo existente de El Desafío.

## Accesibilidad
Objetivos táctiles ≥ 44 px, foco visible `3px solid #F2C230` offset 3, labels en todos los campos, contraste AA, `role="alert"` para errores.

## Fuera de v1
Fotos y lugar, resultado con marcador, reportar contenido, editar publicación.
