import { useEffect, useState, type FormEvent } from 'react'
import { useAuth } from '../auth/context'
import { filesError, tracksUsing } from '../data/files'
import { useFiles } from '../data/FilesProvider'
import { useLife } from '../data/LifeProvider'
import type { FolderTree } from '../raiz/arquivos/domain/tree'
import type { FileItem, Folder, FolderId } from '../raiz/arquivos/domain/types'
import { formatSize } from '../raiz/arquivos/service'
import { downloadFile, openFile } from '../raiz/arquivos/ui/fileActions'
import { Dialog, Icon } from './kit'

export type Item = { kind: 'pasta'; folder: Folder } | { kind: 'arquivo'; file: FileItem }
const place = (tree: FolderTree, id: FolderId) => ['Meus arquivos', ...tree.namesOf(id)].join(' / ')

export function NewFolderDialog({ parent, where, onClose }: { parent: FolderId; where: string; onClose(): void }) {
  const files = useFiles()
  const { say } = useLife()
  return (
    <Dialog label="Nova pasta" onClose={onClose}>
      <div className="sheet">
        <div className="cardhead"><h2>Nova pasta</h2><button type="button" className="btn quiet" onClick={onClose}>Cancelar</button></div>
        <NameForm label={`Nome da pasta, dentro de ${where}`} button="Criar pasta" onSubmit={async (name) => { const f = await files.createFolder(parent, name); say(`Pasta ${f.name} criada`); onClose() }} />
      </div>
    </Dialog>
  )
}

function NameForm({ label, initial = '', button, onSubmit }: { label: string; initial?: string; button: string; onSubmit(name: string): Promise<void> }) {
  const [name, setName] = useState(initial)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true); setError('')
    try { await onSubmit(name) } catch (err) { setError(filesError(err)); setBusy(false) }
  }
  return (
    <form className="stack" style={{ gap: 14 }} onSubmit={(e) => void submit(e)} noValidate>
      <label className="field">{label}<input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} autoFocus autoComplete="off" /></label>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="btn pri" disabled={busy}>{busy ? 'Salvando…' : button}</button>
    </form>
  )
}

/** Tudo o que dá para fazer com uma pasta ou arquivo. */
export function ItemDialog({ item, tree, onClose }: { item: Item; tree: FolderTree; onClose(): void }) {
  const files = useFiles()
  const { say } = useLife()
  const [step, setStep] = useState<'menu' | 'renomear' | 'mover' | 'excluir'>('menu')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const folder = item.kind === 'pasta' ? item.folder : null
  const file = item.kind === 'arquivo' ? item.file : null
  const { name, isFavorite } = folder ?? file!
  const parent = folder ? folder.parentId : file!.folderId

  async function run(op: () => Promise<unknown>, done?: string, close = true) {
    setBusy(true); setError('')
    try { await op(); if (done) say(done); if (close) onClose() } catch (e) { setError(filesError(e)) } finally { setBusy(false) }
  }
  const targets: { id: FolderId; label: string; depth: number }[] = [{ id: null, label: 'Meus arquivos', depth: 0 }, ...tree.flatten().map((x) => ({ id: x.folder.id as FolderId, label: x.folder.name, depth: x.depth + 1 }))]
    .filter((t) => t.id !== parent && !(folder && tree.isSelfOrDescendant(t.id, folder.id)))
  return (
    <Dialog label={name} onClose={onClose}>
      <div className="sheet">
        <div className="cardhead"><h2 style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{name}</h2><button type="button" className="btn quiet" onClick={onClose}>Fechar</button></div>
        <p className="muted">{file ? `${formatSize(file.sizeBytes)} · ` : ''}em {place(tree, parent)}</p>
        {step === 'menu' && (
          <div className="areas">
            {file && <button type="button" className="btn" disabled={busy} onClick={() => void run(() => openFile(files, file))}>Abrir</button>}
            {file && <button type="button" className="btn" disabled={busy} onClick={() => void run(() => downloadFile(files, file))}>Baixar</button>}
            <button type="button" className="btn" onClick={() => setStep('renomear')}>Renomear</button>
            <button type="button" className="btn" onClick={() => setStep('mover')}>Mover</button>
            <button type="button" className="btn" disabled={busy} onClick={() => void run(() => (folder ? files.setFolderFavorite(folder, !isFavorite) : files.setFileFavorite(file!, !isFavorite)), isFavorite ? 'Saiu dos favoritos' : 'Nos favoritos')}>{isFavorite ? 'Tirar dos favoritos' : 'Favoritar'}</button>
            <button type="button" className="btn danger" onClick={() => setStep('excluir')}>Excluir</button>
          </div>
        )}
        {step === 'renomear' && <NameForm label="Novo nome" initial={name} button="Renomear" onSubmit={async (v) => {
          if (folder) await files.renameFolder(folder, v); else await files.renameFile(file!, v)
          say('Renomeado'); onClose()
        }} />}
        {step === 'mover' && (
          <div className="stack" style={{ gap: 6 }}><p>Mover para</p>
            {targets.length === 0 && <p className="muted">Não há outra pasta para onde mover.</p>}
            {targets.map((t) => <button key={t.id ?? 'raiz'} type="button" className="btn" style={{ justifyContent: 'flex-start', textAlign: 'left', gap: 10, marginLeft: Math.min(t.depth, 5) * 16 }} disabled={busy}
              onClick={() => void run(() => (folder ? files.moveFolder(folder, t.id) : files.moveFile(file!, t.id)), `Movido para ${t.label}`)}><Icon name="arquivos" />{t.label}</button>)}
          </div>
        )}
        {step === 'excluir' && (
          <div className="stack" style={{ gap: 14 }}>
            {folder ? <p>Excluir esta pasta? Só dá certo se ela estiver vazia.</p> : <FileWarning file={file!} />}
            <div className="pairbtn"><button type="button" className="btn" onClick={() => setStep('menu')}>Voltar</button>
              <button type="button" className="btn danger" disabled={busy} onClick={() => void run(() => (folder ? files.deleteFolder(folder) : files.deleteFile(file!)), folder ? 'Pasta excluída' : 'Arquivo excluído')}>{busy ? 'Excluindo…' : 'Confirmar exclusão'}</button></div>
          </div>
        )}
        {error && <p className="error" role="alert">{error}</p>}
      </div>
    </Dialog>
  )
}

function FileWarning({ file }: { file: FileItem }) {
  const { client, mode } = useAuth()
  const db = mode === 'supabase' ? client : null
  const [tracks, setTracks] = useState<string[] | 'falhou' | null>(db ? null : [])
  useEffect(() => {
    if (!db) return
    let on = true
    tracksUsing(db, file.id).then((t) => { if (on) setTracks(t) }, () => { if (on) setTracks('falhou') })
    return () => { on = false }
  }, [db, file.id])
  return (
    <div role="status"><p>O arquivo sai do LIFE e do Raiz. Não dá para desfazer.</p>
      <p className="muted" style={{ marginTop: 6 }}>{tracks === null ? 'Conferindo se ele é usado em Estudos…' : tracks === 'falhou' ? 'Não consegui conferir se ele é usado em Estudos. Se for, o vínculo também some.'
        : tracks.length ? `É material de ${tracks.join(', ')}, em Estudos. O vínculo também some.` : ''}</p></div>
  )
}
