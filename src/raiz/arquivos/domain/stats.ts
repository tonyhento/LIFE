/**
 * Contagens de Arquivos para a navegação e os cards de pasta: arquivos
 * diretos, subpastas, total com as subpastas, tipos presentes e espaço usado.
 */
import type { FolderTree } from './tree'
import type { FileItem, Folder, FolderId } from './types'

export type FileKind = 'PDF' | 'IMG' | 'DOC' | 'XLS' | 'TXT' | 'ARQ'

/** Tipo curto do arquivo (selo do card e ícone da lista). */
export function fileKind(file: Pick<FileItem, 'name' | 'mimeType'>): FileKind {
  const type = file.mimeType ?? ''
  const ext = file.name.toLowerCase().split('.').pop() ?? ''
  if (type === 'application/pdf' || ext === 'pdf') return 'PDF'
  if (type.startsWith('image/') || ['jpg', 'jpeg', 'png', 'gif', 'webp', 'heic', 'svg'].includes(ext)) return 'IMG'
  if (/sheet|excel|csv/.test(type) || ['xls', 'xlsx', 'csv', 'ods'].includes(ext)) return 'XLS'
  if (/word|document/.test(type) || ['doc', 'docx', 'odt', 'rtf'].includes(ext)) return 'DOC'
  if (type.startsWith('text/') || ['txt', 'md'].includes(ext)) return 'TXT'
  return 'ARQ'
}

export interface FolderStats {
  /** Arquivos diretamente na pasta */
  files: number
  /** Subpastas diretas */
  folders: number
  /** Arquivos na pasta e em todas as subpastas */
  total: number
  /** Tipos dos arquivos diretos (até 3, os mais comuns primeiro) */
  kinds: FileKind[]
}

export interface FilesStats {
  byFolder: Map<string, FolderStats>
  /** Arquivos na raiz de /arquivos */
  rootFiles: number
  totalFiles: number
  totalBytes: number
}

export function filesStats(tree: FolderTree, files: FileItem[]): FilesStats {
  const byFolder = new Map<string, FolderStats>()
  const kindCount = new Map<string, Map<FileKind, number>>()
  for (const f of tree.byId.values()) byFolder.set(f.id, { files: 0, folders: tree.childrenOf(f.id).length, total: 0, kinds: [] })
  let rootFiles = 0
  let totalBytes = 0
  for (const file of files) {
    totalBytes += file.sizeBytes
    if (file.folderId === null) {
      rootFiles++
      continue
    }
    const own = byFolder.get(file.folderId)
    if (!own) continue
    own.files++
    const counts = kindCount.get(file.folderId) ?? new Map<FileKind, number>()
    const k = fileKind(file)
    counts.set(k, (counts.get(k) ?? 0) + 1)
    kindCount.set(file.folderId, counts)
    // soma no total da pasta e de todas as pastas acima
    let current: FolderId = file.folderId
    const guard = new Set<string>()
    while (current && !guard.has(current)) {
      guard.add(current)
      const st = byFolder.get(current)
      if (st) st.total++
      current = tree.byId.get(current)?.parentId ?? null
    }
  }
  for (const [id, counts] of kindCount) {
    const st = byFolder.get(id)
    if (st) st.kinds = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k]) => k)
  }
  return { byFolder, rootFiles, totalFiles: files.length, totalBytes }
}

/** "2 pastas · 3 arquivos", "vazia" */
export function folderSummary(st: Pick<FolderStats, 'files' | 'folders'> | undefined): string {
  if (!st || (st.files === 0 && st.folders === 0)) return 'vazia'
  const parts = []
  if (st.folders) parts.push(`${st.folders} ${st.folders === 1 ? 'pasta' : 'pastas'}`)
  if (st.files) parts.push(`${st.files} ${st.files === 1 ? 'arquivo' : 'arquivos'}`)
  return parts.join(' · ')
}

export interface TreeRow {
  folder: Folder
  depth: number
}

/** Pastas visíveis: a raiz e, em cada pasta do caminho aberto, as filhas. */
export function visibleRows(tree: FolderTree, current: FolderId): TreeRow[] {
  const open = new Set<string>()
  let id = current
  const guard = new Set<string>()
  while (id && !guard.has(id)) {
    guard.add(id)
    open.add(id)
    id = tree.byId.get(id)?.parentId ?? null
  }
  const rows: TreeRow[] = []
  const walk = (parent: FolderId, depth: number) => {
    for (const folder of tree.childrenOf(parent)) {
      rows.push({ folder, depth })
      if (open.has(folder.id)) walk(folder.id, depth + 1)
    }
  }
  walk(null, 0)
  return rows
}

