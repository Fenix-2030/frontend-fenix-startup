# Base de componentes: shadcn/ui + Base UI con tema Pizarra (SCRUM-179)

Decisión del dueño (2026-11-13): los componentes de interfaz nuevos salen de **shadcn/ui con
Base UI** como primitivas (no Radix), vestidos con los tokens **Pizarra**. El código de cada
componente se copia al repo (`src/components/ui/`, es nuestro); Base UI (`@base-ui/react`) queda
como dependencia y aporta la accesibilidad (foco, teclado, ARIA).

## Qué hay instalado

| Pieza | Dónde | Para qué |
|---|---|---|
| `components.json` | raíz del repo | Configuración del CLI de shadcn: estilo `base-nova` (Base UI), Tailwind 4 con variables CSS, alias `@/`. |
| Alias `@/` → `src/` | `tsconfig.json` (`paths`) y `vite.config.ts` (`resolve.alias`) | Los componentes de shadcn importan `@/lib/utils` y `@/components/ui/...`. |
| `cn()` | `src/lib/utils.ts` | `clsx` + `tailwind-merge` (con la escala `text-t1`…`text-t3` registrada). |
| Tema Pizarra | `src/styles/pizarraTokens.css` (valores, dentro de `.pz-app`) y `src/styles/index.css` (`@theme inline`, nombres de utilidades) | Mapea `--background`, `--primary`, `--ring`, `--radius`… a tokens `--pz-*`. |
| Dialog | `src/components/ui/dialog.tsx` | Primer componente. `Modal` y `ConfirmModal` usan sus mismas primitivas de Base UI. |
| Combobox | `src/components/ui/combobox.tsx` | SCRUM-136. Base de `ComunaPicker` (variante `pizarra`). Traído a mano desde el repo de shadcn (`apps/v4/registry/bases/base/ui/combobox.tsx` @ e62c943): el registro estaba bloqueado. |

## Agregar un componente nuevo

1. Comprueba que la tarjeta lo necesita (regla de adopción incremental, abajo).
2. En la raíz del repo de frontend:

   ```bash
   npx shadcn@latest add <componente>   # p. ej. combobox, tabs, popover
   ```

   El CLI lee `components.json`, descarga la variante **Base UI** del componente (estilo
   `base-nova`) y lo deja en `src/components/ui/<componente>.tsx`. Si pide dependencias, instala
   solo `@base-ui/react` (ya está) y lo que el componente use de verdad.
   - Revisa el diff: **ningún import de `@radix-ui/*`**. Si aparece, el componente no es la variante
     Base UI: descártalo.
   - El CLI puede proponer agregar variables CSS a `src/styles/index.css` (paleta `neutral` por
     defecto): **no las aceptes**; el tema ya está definido (ver "Vestir con Pizarra").
   - El CLI puede instalar `lucide-react` para íconos. Si el componente usa uno o dos íconos,
     reemplázalos por un `<svg>` en línea (como el ✕ de `dialog.tsx`) y no agregues la dependencia.
3. Sin acceso al registro (`ui.shadcn.com` bloqueado por la red): copia el código de la variante
   Base UI desde la documentación de shadcn o desde `node_modules/@base-ui/react/docs/` y aplica
   los mismos pasos de vestido. El resultado debe quedar igual que con el CLI.
4. Tests Vitest del componente (render, teclado, roles ARIA) y una captura 390/1280 px.

## Vestir con Pizarra

- Usa **solo** las utilidades del tema: `bg-background`, `bg-popover`, `text-popover-foreground`,
  `text-muted-foreground`, `bg-primary`/`text-primary-foreground`, `bg-destructive`,
  `border-border`, `border-input`, `outline-ring`, `bg-overlay`, `rounded-pz`,
  `font-pz-heading` (Archivo) y `font-pz-body` (Instrument Sans).
- **Prohibido** dejar clases de la paleta por defecto de shadcn (`bg-white`, `bg-black/50`,
  `text-neutral-*`, `zinc-*`…) o sus radios (`rounded-lg`, `rounded-xl`). Los colores de
  Tailwind están desactivados en `index.css`, así que esas clases no pintan nada: si algo se ve
  "sin color", es que quedó una clase de shadcn sin vestir.
- Las variables solo existen dentro de **`.pz-app`**. Los componentes que van a un portal en
  `<body>` deben ponerle `pz-app` al portal (como `DialogPortal`), o montarse con `container`
  dentro de la pantalla.
- **Foco visible ≥ 3:1**: `focus-visible:outline-3 focus-visible:outline-offset-2
  focus-visible:outline-ring`. Medido: amarillo sobre `--pz-carbon-claro` 6,5:1; sobre papel hueso
  (`.pzl-paper`, SCRUM-137) el tema cambia `--ring` a tinta: 12,9:1. Texto del popover 9,7:1;
  texto secundario 7,1:1; tinta sobre amarillo (primary) 9,7:1.
- **Movimiento**: animaciones solo con el prefijo `motion-safe:` (p. ej.
  `motion-safe:transition-opacity motion-safe:duration-150` con `data-starting-style:`/
  `data-ending-style:`). Con `prefers-reduced-motion: reduce` no hay animación. Motion (la
  librería) no entra en esta base: solo cuando una tarjeta lo pida, cargado en su ruta y conectado
  a `useMotionMode`.
- Objetivo táctil ≥ 44 px en controles (`h-11 w-11`).

## Regla de adopción incremental

- **No se reescribe lo que funciona.** Un componente de shadcn entra cuando una tarjeta lo
  necesita (p. ej. Combobox en SCRUM-136), no antes.
- Cuando un componente propio se migra a una primitiva de Base UI, **su API pública no cambia**
  (como `Modal`/`ConfirmModal` en SCRUM-179) y sus tests existentes siguen verdes.
- Cada dependencia nueva se justifica en el PR (mantenimiento, licencia, peso en el bundle
  inicial).

## Modal y ConfirmModal (SCRUM-179)

- Misma API: montado = abierto; `title`, `onClose`, `closeDisabled`, `returnFocusFallbackRef`,
  `children` (y las props de `ConfirmModal`).
- Por dentro: `Dialog.Root` de Base UI (`modal`), con el portal montado **en el lugar** del
  componente para conservar el scope de la pantalla (`.pz-app`, `.pzd [role=dialog]
  :focus-visible`) y el aspecto Multicancha actual (sin regresión visual).
- Ganan de Base UI: el resto de la página queda `aria-hidden`/inert mientras el modal está
  abierto, bloqueo de scroll, guardas de foco y Escape (que respeta el `stopPropagation` de
  `ComunaPicker`). Conservan, síncronos: foco inicial en ✕ (o en el contenedor si está
  deshabilitado), Tab atrapado, retorno del foco al disparador (o al destino alternativo D2) y
  cierre bloqueado con `closeDisabled`.
- Rol: `role="dialog"` también en `ConfirmModal` (AC-4 admite `dialog`): cambiarlo a
  `alertdialog` rompería 67 consultas de tests de pantallas y no cambia el comportamiento.

## ComunaPicker sobre Combobox (SCRUM-136)

- Misma API + `variant?: 'default' | 'pizarra'`. Sin la prop queda el aspecto Multicancha
  (TeamForm, VenueForm); `pizarra` va directo sobre carbón (sin `.pzl-paper`) y usa
  `pzc-label`/`pzl-input`/`pzc-muted`/`pzl-error` como `FormField variant="pizarra"`.
- La lista flota (Positioner de Base UI) con el portal **en el lugar** del componente: conserva
  el scope de la pantalla y, dentro de un `Modal`, queda dentro del diálogo (no inerte).
- Base UI aplica el patrón modal del combobox: con la lista abierta el resto de la página queda
  `aria-hidden` (las regiones `aria-live` no), y `aria-controls` existe solo con la lista
  desplegada. En tests, consulta lo de fuera del combobox con la lista cerrada (`pickComuna`
  cierra con Escape) o por texto/selector.
- `disabled` va en el input, no en `Root`: el de `Root` llega al DOM un render tarde.
- Escape: con la lista abierta la cierra; con búsqueda la limpia; en reposo sube al `Modal`
  padre (se cancela el "vaciar selección" de Base UI y se permite la propagación).
