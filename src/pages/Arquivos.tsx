import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router'
import { useAuth } from '../auth/context'
import { filesError, loadFiles, type FilesQuery, type FilesView } from '../data/files'
import { useFiles } from '../data/FilesProvider'
import { shortDate, toISO } from '../lib/dates'
import { fileKind, folderSummary, type FileKind } from '../raiz/arquivos/domain/stats'
import { namesFromSplat } from '../raiz/arquivos/domain/tree'
import type { FileItem } from '../raiz/arquivos/domain/types'
import { formatSize } from '../raiz/arquivos/service'
import { openFile } from '../raiz/arquivos/ui/fileActions'
import { ItemDialog, NewFolderDialog, type Item } from '../ui/FileDialogs'
import { Icon } from '../ui/kit'
import { usePageMenu } from '../ui/PageMenu'
import { Header } from './Header'

const KIND_COLOR: Record<FileKind, string> = { PDF: 'var(--rosa)', IMG: 'var(--agua)', DOC: 'var(--lilas)', XLS: 'var(--verde)', TXT: 'var(--mar)', ARQ: 'var(--sol)' }
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

export function Arquivos() {
  const files = useFiles()
  const { mode: account } = useAuth()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const [params, setParams] = useSearchParams()
  const search = params.get('busca')?.trim() ?? ''
  const favorites = params.get('ver') === 'favoritos'
  const names = useMemo(() => namesFromSplat(pathname.replace(/^\/arquivos\/?/, '')), [pathname])
  const query = useMemo<FilesQuery>(() => (search ? { mode: 'busca', text: search } : favorites ? { mode: 'favoritos' } : { mode: 'pasta', names }), [search, favorites, names])
  const key = JSON.stringify(query)
  const [got, setGot] = useState<{ key: string; view?: FilesView; error?: string } | null>(null)
  const [open, setOpen] = useState<Item | null>(null)
  const [creating, setCreating] = useState(false)
  const [sending, setSending] = useState<string | null>(null)
  const [result, setResult] = useState<{ key: string; sent: number; failed: string[] } | null>(null)
  const [error, setError] = useState('')
  const [over, setOver] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const turn = useRef(0)

  const reload = useCallback(() => {
    const mine = ++turn.current
    loadFiles(files, query).then(
      (view) => { if (mine === turn.current) setGot({ key, view }) },
      (e: unknown) => { if (mine === turn.current) setGot((old) => ({ key, view: old?.key === key ? old.view : undefined, error: filesError(e) })) },
    )
  }, [files, query, key])
  const cancel = useCallback(() => { turn.current++ }, [])
  useEffect(() => {
    reload()
    const back = () => { if (document.visibilityState === 'visible') reload() }
    const off = files.subscribe(reload)
    document.addEventListener('visibilitychange', back)
    window.addEventListener('online', back)
    return () => { cancel(); off(); document.removeEventListener('visibilitychange', back); window.removeEventListener('online', back) }
  }, [files, reload, cancel])

  const now = got?.key === key ? got : null
  const view = now?.view
  const folderId = view?.folderId
  const canAdd = folderId !== undefined && !sending
  const here = names.at(-1) ?? 'Meus arquivos'

  async function upload(list: File[]) {
    if (!list.length || folderId === undefined || sending) return
    const failed: string[] = []
    setResult(null)
    for (const [i, f] of list.entries()) {
      setSending(list.length === 1 ? `Enviando ${f.name}…` : `Enviando ${i + 1} de ${list.length}…`)
      try { await files.uploadFile(folderId, f) } catch (e) { failed.push(`${f.name}: ${filesError(e)}`) }
    }
    setSending(null)
    setResult({ key, sent: list.length - failed.length, failed })
  }
  function find(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const text = String(new FormData(e.currentTarget).get('busca') ?? '').trim()
    void navigate(text ? `/arquivos?busca=${encodeURIComponent(text)}` : '/arquivos')
  }
  const show = (f: FileItem) => { setError(''); openFile(files, f).catch((e: unknown) => setError(filesError(e))) }
  const current = folderId ? view?.tree.byId.get(folderId) : undefined
  const done = result?.key === key ? result : null

  usePageMenu(canAdd ? { title: 'Arquivos', actions: [{ label: 'Enviar arquivo', run: () => input.current?.click() }, { label: 'Nova pasta', run: () => setCreating(true) }] } : null)

  return (
    <>
      <Header title="Arquivos" sub={view ? `${count(view.stats.totalFiles, 'arquivo', 'arquivos')} · ${formatSize(view.stats.totalBytes)}` : undefined} />
      {account === 'demo' && <p className="muted">Na demonstração, os arquivos somem ao recarregar a página.</p>}
      <div className="filebar">
        <form role="search" onSubmit={find} key={search}><input className="input" type="search" name="busca" defaultValue={search} aria-label="Buscar arquivos e pastas" placeholder="Buscar arquivos e pastas" enterKeyHint="search" /></form>
        <button type="button" className="btn" disabled={!canAdd} onClick={() => setCreating(true)}>Nova pasta</button>
        <button type="button" className="btn pri" disabled={!canAdd} onClick={() => input.current?.click()}>Enviar arquivo</button>
        <input ref={input} type="file" multiple hidden data-testid="upload" onChange={(e) => { const list = [...(e.target.files ?? [])]; e.target.value = ''; void upload(list) }} />
      </div>
      <div className="pills" role="group" aria-label="Exibir">
        <button type="button" className="pill" aria-pressed={!favorites && !search} onClick={() => { if (favorites || search) setParams({}) }}>Pastas</button>
        <button type="button" className="pill" aria-pressed={favorites && !search} onClick={() => setParams({ ver: 'favoritos' })}>Favoritos</button>
      </div>
      <section className="card dropzone" data-over={over || undefined} aria-label="Conteúdo"
        onDragOver={(e) => { if (canAdd && e.dataTransfer.types.includes('Files')) { e.preventDefault(); setOver(true) } }}
        onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false) }}
        onDrop={(e) => { e.preventDefault(); setOver(false); if (canAdd) void upload([...e.dataTransfer.files]) }}>
        <div className="cardhead">
          {search ? <h2>Busca: {search}</h2> : favorites ? <h2>Favoritos</h2> : (
            <nav aria-label="Caminho" className="crumbs">
              {['Meus arquivos', ...names].map((n, i, all) => i === all.length - 1
                ? <h2 key={i} aria-current="page">{n}</h2>
                : <span key={i}><Link to={['/arquivos', ...names.slice(0, i).map(encodeURIComponent)].join('/')}>{n}</Link> / </span>)}
            </nav>
          )}
          {search ? <Link className="btn quiet" to="/arquivos">Limpar</Link>
            : current && <button type="button" className="icon" aria-label={`Ações da pasta ${current.name}`} onClick={() => setOpen({ kind: 'pasta', folder: current })}><Icon name="maisareas" stroke={3.2} /></button>}
        </div>
        <div role="status">
          {sending && <p className="muted" style={{ marginTop: 8 }}>{sending}</p>}
          {!sending && done && done.sent > 0 && <p className="muted" style={{ marginTop: 8 }}>{count(done.sent, 'arquivo enviado', 'arquivos enviados')}.</p>}
        </div>
        {done?.failed.map((f) => <p className="error" role="alert" key={f} style={{ marginTop: 8 }}>{f}</p>)}
        {(now?.error || error) && <p className="error" role="alert" style={{ marginTop: 8 }}>{now?.error || error} {now?.error && <button type="button" className="btn quiet" onClick={reload}>Tentar de novo</button>}</p>}
        {!view && !now?.error && <p className="muted" style={{ marginTop: 8 }}>Buscando seus arquivos…</p>}
        {view?.missing && <p style={{ marginTop: 8 }}>Esta pasta não existe mais. <Link to="/arquivos">Ir para Meus arquivos</Link></p>}
        {view && !view.missing && view.folders.length + view.files.length === 0 && (
          <p className="muted" style={{ marginTop: 8 }}>{search ? 'Nada encontrado com esse nome.' : favorites ? 'Nenhum favorito ainda. Abra as ações de um arquivo e toque em Favoritar.' : 'Pasta vazia. Envie um arquivo ou crie uma pasta. No computador, dá para arrastar os arquivos para cá.'}</p>
        )}
        {view && view.folders.length > 0 && (
          <ul className="folders" aria-label="Pastas">{view.folders.map((f) => (
            <li key={f.id}>
              <Link to={view.tree.routeOf(f.id)} aria-label={`Abrir pasta ${f.name}`}><span style={{ color: 'var(--sol)', display: 'grid' }}><Icon name="arquivos" size={30} stroke={1.6} /></span>
                <b>{f.isFavorite && <span aria-label="Favorita">★ </span>}{f.name}</b><span className="muted">{folderSummary(view.stats.byFolder.get(f.id))}</span></Link>
              <button type="button" className="icon" aria-label={`Ações da pasta ${f.name}`} onClick={() => setOpen({ kind: 'pasta', folder: f })}><Icon name="maisareas" stroke={3.2} /></button>
            </li>
          ))}</ul>
        )}
        {view && view.files.length > 0 && (
          <ul aria-label="Arquivos" style={{ marginTop: 12 }}>{view.files.map((f) => (
            <li className="row" key={f.id}>
              <span className="kind" aria-hidden="true" style={{ background: KIND_COLOR[fileKind(f)] }}>{fileKind(f)}</span>
              <button type="button" className="grow" aria-label={`Abrir ${f.name}`} onClick={() => show(f)}><span>{f.isFavorite && <span aria-label="Favorito">★ </span>}{f.name}</span>
                <small>{formatSize(f.sizeBytes)} · {shortDate(toISO(new Date(f.updatedAt)))}/{new Date(f.updatedAt).getFullYear()}{query.mode !== 'pasta' && ` · em ${view.tree.namesOf(f.folderId).join(' / ') || 'Meus arquivos'}`}</small></button>
              <button type="button" className="icon" aria-label={`Ações de ${f.name}`} onClick={() => setOpen({ kind: 'arquivo', file: f })}><Icon name="maisareas" stroke={3.2} /></button>
            </li>
          ))}</ul>
        )}
      </section>
      {creating && folderId !== undefined && <NewFolderDialog parent={folderId} where={here} onClose={() => setCreating(false)} />}
      {open && view && <ItemDialog item={open} tree={view.tree} onClose={() => {
        setOpen(null)
        // a pasta aberta foi movida ou excluída: volta para um lugar que existe
        if (open.kind === 'pasta' && open.folder.id === folderId) void files.tree().then((t) => navigate(t.byId.has(open.folder.id) ? t.routeOf(open.folder.id) : t.routeOf(open.folder.parentId), { replace: true })).catch(() => {})
      }} />}
    </>
  )
}
