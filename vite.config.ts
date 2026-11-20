import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // SCRUM-179: alias `@/` = `src/` (lo exigen components.json y los componentes de shadcn/ui).
  resolve: {
    // `/src` = raíz del proyecto (Vite y Vitest), sin depender de @types/node.
    alias: [{ find: /^@\//, replacement: '/src/' }],
  },
  build: {
    rolldownOptions: {
      output: {
        // SCRUM-190: chunks de vendor. React + router cambian poco: chunk propio, cacheable entre
        // deploys. Base UI + floating-ui (ComunaPicker, diálogos) en otro, que solo bajan las rutas
        // que lo usan. El resto lo reparte el code-splitting por ruta (router.tsx).
        // Review B3: sin agrupar, /partidos/nuevo bajaba 12–15 archivos chicos tras la entrada y en
        // HTTP/1.1 (6 conexiones) salían en varias tandas, retrasando su cadena de datos. `app-core`
        // (api, errores, comunas, 401) y `app-shared` (servicios y utilidades de equipos, partidos y
        // canchas) dejan cada ruta en ≤ 6 archivos. Solo módulos compartidos (minShareCount 2).
        codeSplitting: {
          groups: [
            {
              name: 'vendor-react',
              priority: 3,
              test: /[\\/]node_modules[\\/](react|react-dom|scheduler|react-router|react-router-dom|cookie|set-cookie-parser)[\\/]/,
            },
            {
              name: 'vendor-base-ui',
              priority: 3,
              test: /[\\/]node_modules[\\/](@base-ui|@floating-ui|tabbable|reselect|use-sync-external-store)[\\/]/,
            },
            {
              name: 'app-core',
              test: /[\\/]src[\\/](utils[\\/](errors|validation)|services[\\/]comunas|hooks[\\/]useLogoutOn401|constants[\\/]routes)\./,
              // Antes que app-shared: lo que usa la entrada (rutas, api) no debe arrastrar app-shared a `/`.
              priority: 2,
              minShareCount: 2,
            },
            {
              name: 'app-shared',
              priority: 1,
              test: /[\\/]src[\\/](services[\\/](teams|matches|venues)\.|utils[\\/](match|venue)\w*\.|constants[\\/](teams|matches|sports)\.|features[\\/]desafios[\\/](Escudo|bandeja|versusText|cuando)\.|features[\\/]muro[\\/]muroText\.|utils[\\/]jwt\.)/,
              minShareCount: 2,
            },
          ],
        },
      },
    },
  },
})
