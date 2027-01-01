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
        // o banco da demonstração é grande e precisa de internet só para quem a abre: não entra na instalação
        if (!/^assets\/demo-/.test(name)) files.add('/' + name)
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
// A hospedagem redireciona /index.html para /, e o navegador se recusa a abrir uma
// página guardada a partir de um redirecionamento: pede por / e guarda uma cópia limpa.
const isPage = (r) => (r.headers.get('content-type') || '').includes('text/html')
async function save(cache, file) {
  const r = await fetch(new Request(file === '/index.html' ? '/' : file, { cache: 'reload' }))
  if (!r.ok) throw new Error(file + ': ' + r.status)
  // no meio de uma publicação, a hospedagem responde a página no lugar de um arquivo que ainda não tem
  if (file !== '/index.html' && isPage(r)) throw new Error(file + ': veio a página')
  await cache.put(file, r.redirected ? new Response(await r.blob(), { status: 200, headers: r.headers }) : r)
}
// Versão anterior com a página guardada desse jeito, ou com a página no lugar de um arquivo, não abre, então não há onde tocar em "Atualizar".
async function broken() {
  for (const k of await caches.keys()) {
    if (k === CACHE || !k.startsWith('life-')) continue
    const old = await caches.open(k)
    const page = await old.match('/index.html')
    if (page && page.redirected) return true
    for (const q of await old.keys()) if (new URL(q.url).pathname.startsWith('/assets/') && isPage(await old.match(q))) return true
  }
  return false
}
let rescue = false
self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE)
    await Promise.all(FILES.map((f) => save(cache, f)))
    rescue = await broken()
    if (rescue) await self.skipWaiting()
  })())
})
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('life-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
      // a tela em branco não tem como se recarregar sozinha; sem esperar, porque a página nova só vem depois desta ativação
      .then(() => self.clients.matchAll({ type: 'window' }))
      .then((all) => { if (rescue) for (const c of all) c.navigate(c.url).catch(() => {}) }),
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
