import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'
import { defineConfig } from 'vite'
export default defineConfig({
  plugins: [react(), tailwind()],
  server: { strictPort: true },
  build: {
    rolldownOptions: {
      output: { codeSplitting: { groups: [{ name: 'router', test: /node_modules\/react-router/ }] } },
    },
  },
})
