// Roda antes do app. Se um arquivo dele não carregar (publicação no meio, cópia ruim guardada),
// busca a versão certa e abre de novo, em vez de deixar a tela em branco.
// Não mexe nos dados da pessoa: só na cópia guardada dos arquivos do app.
(function () {
  var KEY = 'life:conserto'
  var started = false
  function show(text, button) {
    var root = document.getElementById('root')
    if (!root) return
    root.textContent = ''
    var box = document.createElement('div')
    box.setAttribute('role', 'status')
    box.style.cssText = 'max-width:32ch;margin:30vh auto 0;padding:0 16px;font:16px/1.5 system-ui,sans-serif;color:#eef2f3;text-align:center'
    var p = document.createElement('p')
    p.textContent = text
    box.appendChild(p)
    if (button) {
      var b = document.createElement('button')
      b.type = 'button'
      b.textContent = 'Tentar de novo'
      b.style.cssText = 'margin-top:16px;min-height:44px;padding:0 20px;border:0;border-radius:12px;background:#f5c64f;color:#11181d;font:600 16px system-ui,sans-serif;cursor:pointer'
      b.onclick = function () { save(0); repair() }
      box.appendChild(b)
    }
    root.appendChild(box)
    document.documentElement.style.background = '#11181d'
  }
  function count() { try { return Number(sessionStorage.getItem(KEY)) || 0 } catch { return 9 } }
  function save(n) { try { sessionStorage.setItem(KEY, String(n)) } catch { /* navegação privada */ } }
  async function fresh(url) {
    var r = await fetch(url, { cache: 'reload' })
    if (!r.ok) throw new Error(url)
    return r
  }
  async function repair() {
    show('Atualizando o LIFE…')
    var regs = navigator.serviceWorker ? await navigator.serviceWorker.getRegistrations() : []
    for (var i = 0; i < 4; i++) {
      try {
        // o endereço / só vem da rede: se chegou, há internet e a cópia ruim pode sair
        var html = await (await fresh('/')).text()
        var files = html.match(/\/assets\/[^"']+\.(?:js|css)/g) || []
        if (!files.length) throw new Error('sem arquivos')
        for (var k of window.caches ? await caches.keys() : []) if (k.indexOf('life-') === 0) await caches.delete(k)
        // "reload" troca também o que o próprio navegador guardou
        await Promise.all(files.map(async function (f) {
          var type = (await fresh(f)).headers.get('content-type') || ''
          if (type.indexOf('text/html') >= 0) throw new Error(f)
        }))
        await Promise.all(regs.map(function (r) { return r.unregister() }))
        save(count() + 1)
        return location.reload()
      } catch { await new Promise(function (ok) { setTimeout(ok, 3000) }) }
    }
    show(navigator.onLine ? 'Não foi possível abrir o LIFE agora. Seus dados estão guardados.' : 'Sem internet para terminar de abrir o LIFE. Seus dados estão guardados.', true)
  }
  window.addEventListener('error', function (e) {
    var t = e.target
    var url = t && (t.src || t.href)
    if (started || !url || String(url).indexOf('/assets/') < 0) return
    started = true
    if (count() < 2) repair()
    else show('Não foi possível abrir o LIFE agora. Seus dados estão guardados.', true)
  }, true)
  window.addEventListener('life:abriu', function () { save(0) })
})()
