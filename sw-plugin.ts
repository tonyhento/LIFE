import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Plugin } from 'vite'

/**
 * Gera dist/sw.js no build. Guarda só os arquivos do próprio app (tela, fonte,
 * ícones). Chamadas ao Supabase NUNCA passam pelo cache: os dados do uso sem
 * internet ficam em src/data/store.ts, separados por conta.
 */
export function serviceWorker(): Plugin {
  return {
    name: 'life-service-worker',
    apply: 'build',
    enforce: 'post',
    generateBundle(_, bundle) {
      const hash = createHash('sha256')
      const files = new Set<string>(['/index.html'])
      for (const [name, item] of Object.entries(bundle)) {
        if (name.endsWith('.map')) continue
        files.add('/' + name)
        hash.update(name).update(item.type === 'chunk' ? item.code : item.source)
      }
      for (const name of readdirSync('public')) {
        // _headers é instrução para a hospedagem, não uma página: pedir por ele daria 404 e o app não instalaria
        if (name.startsWith('_')) continue
        files.add('/' + name)
        hash.update(name).update(readFileSync(join('public', name)))
      }
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: source(hash.digest('hex').slice(0, 12), [...files]) })
    },
  }
}

const source = (version: string, files: string[]) => `const CACHE = 'life-${version}'
const FILES = ${JSON.stringify(files)}
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))))
})
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('life-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})
// A versão nova só assume quando a pessoa toca em "Atualizar".
self.addEventListener('message', (e) => { if (e.data === 'atualizar') self.skipWaiting() })
self.addEventListener('fetch', (e) => {
  const { request } = e
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== location.origin) return
  const path = request.mode === 'navigate' ? '/index.html' : url.pathname
  if (!FILES.includes(path)) return
  e.respondWith(caches.open(CACHE).then((c) => c.match(path)).then((hit) => hit || fetch(request)))
})
`
