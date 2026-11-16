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
        codeSplitting: {
          groups: [
            {
              name: 'vendor-react',
              test: /[\\/]node_modules[\\/](react|react-dom|scheduler|react-router|react-router-dom|cookie|set-cookie-parser)[\\/]/,
            },
            {
              name: 'vendor-base-ui',
              test: /[\\/]node_modules[\\/](@base-ui|@floating-ui|tabbable|reselect|use-sync-external-store)[\\/]/,
            },
          ],
        },
      },
    },
  },
})
