import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  define: {
    // Release do Sentry = commit do deploy (o Render informa em RENDER_GIT_COMMIT).
    'import.meta.env.VITE_SENTRY_RELEASE': JSON.stringify(process.env.VITE_SENTRY_RELEASE || process.env.RENDER_GIT_COMMIT || 'dev'),
  },
})
