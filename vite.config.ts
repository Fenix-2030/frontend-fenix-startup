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
})
