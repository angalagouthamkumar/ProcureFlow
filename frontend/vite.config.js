import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'
import { defineConfig, loadEnv } from 'vite'
export default defineConfig(({ command, mode }) => {
  const api = loadEnv(mode, process.cwd(), 'VITE_').VITE_API_BASE_URL
  const local = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/i.test(api)
  if (command === 'build' && api && !local && !api.startsWith('https://') && !/^\/[^/]/.test(api))
    throw Error('Production API must use HTTPS or a same-origin path.')
  return {
    define:
      command === 'build' && local
        ? { 'import.meta.env.VITE_API_BASE_URL': JSON.stringify('/api/v1') }
        : {},
    plugins: [react(), tailwind()],
    server: { strictPort: true },
    build: {
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [{ name: 'router', test: /node_modules\/react-router/ }],
          },
        },
      },
    },
  }
})
