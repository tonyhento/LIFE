/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { serviceWorker } from './sw-plugin.ts'

export default defineConfig({
  plugins: [react(), serviceWorker()],
  // 5174: o Raiz usa a 5173, então os dois rodam ao mesmo tempo.
  server: { port: 5174, strictPort: true },
  preview: { port: 4174, strictPort: true },
  // tudo o que é só da demonstração sai com o nome "demo-", para o service worker deixar de fora
  build: { rollupOptions: { output: {
    chunkFileNames: (c) => (/demo[\\/]start|pglite/.test(c.facadeModuleId ?? '') || c.moduleIds.some((m) => m.includes('pglite')) ? 'assets/demo-[name]-[hash].js' : 'assets/[name]-[hash].js'),
    assetFileNames: (a) => (/\.(wasm|data|tar\.gz)$/.test(a.names?.[0] ?? '') ? 'assets/demo-[name]-[hash][extname]' : 'assets/[name]-[hash][extname]'),
  } } },
  optimizeDeps: { exclude: ['@electric-sql/pglite'] },
  test: { environment: 'jsdom', setupFiles: ['./src/test-setup.ts'], css: false,
    // os testes nunca usam um banco real, mesmo com .env.local preenchido
    env: { VITE_SUPABASE_URL: '', VITE_SUPABASE_PUBLISHABLE_KEY: '', VITE_AMBIENTE: '' } },
})
