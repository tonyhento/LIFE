/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { serviceWorker } from './sw-plugin.ts'

export default defineConfig({
  plugins: [react(), serviceWorker()],
  // 5174: o Raiz usa a 5173, então os dois rodam ao mesmo tempo.
  server: { port: 5174, strictPort: true },
  preview: { port: 4174, strictPort: true },
  test: { environment: 'jsdom', setupFiles: ['./src/test-setup.ts'], css: false },
})
