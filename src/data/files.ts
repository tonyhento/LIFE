import type { SupabaseClient } from '@supabase/supabase-js'
import { compareNames } from '../raiz/arquivos/domain/names'
import { filesStats, type FilesStats } from '../raiz/arquivos/domain/stats'
import type { FolderTree } from '../raiz/arquivos/domain/tree'
import { FilesError, type FileItem, type Folder, type FolderId } from '../raiz/arquivos/domain/types'
import type { FilesService } from '../raiz/arquivos/service'

export type FilesQuery = { mode: 'pasta'; names: string[] } | { mode: 'busca'; text: string } | { mode: 'favoritos' }
export interface FilesView {
  tree: FolderTree
  stats: FilesStats
  /** Pasta aberta; `undefined` na busca, em Favoritos e quando a pasta não existe. */
  folderId: FolderId | undefined
  missing: boolean
  folders: Folder[]
  files: FileItem[]
}

export async function loadFiles(s: FilesService, q: FilesQuery): Promise<FilesView> {
  const { tree, files: all } = await s.overview()
  const base = { tree, stats: filesStats(tree, all), folderId: undefined, missing: false }
  if (q.mode === 'pasta') {
    const folderId = tree.resolve(q.names)
    if (folderId === undefined) return { ...base, missing: true, folders: [], files: [] }
    const view = await s.loadFolder(folderId)
    return { ...base, tree: view.tree, folderId, folders: view.folders, files: [...view.files].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || compareNames(a.name, b.name)) }
  }
  const r = q.mode === 'busca' ? await s.search(q.text) : await s.favorites()
  return { ...base, folders: [...r.folders].sort((a, b) => compareNames(a.name, b.name)), files: [...r.files].sort((a, b) => compareNames(a.name, b.name)) }
}

/** Trilhas de Estudos (no Raiz) em que o arquivo é material: excluir o arquivo desfaz o vínculo. */
export async function tracksUsing(db: SupabaseClient, fileId: string): Promise<string[]> {
  const links = await db.from('study_materials').select('track_id').eq('file_id', fileId)
  if (links.error) throw new FilesError('falha', links.error.message)
  const ids = [...new Set((links.data as { track_id: string }[]).map((l) => l.track_id))]
  if (!ids.length) return []
  const tracks = await db.from('study_tracks').select('id, name').in('id', ids)
  if (tracks.error) throw new FilesError('falha', tracks.error.message)
  return (tracks.data as { name: string }[]).map((t) => t.name).sort(compareNames)
}

export const filesError = (e: unknown) =>
  !navigator.onLine ? 'Os Arquivos precisam de internet. Confira a conexão e tente de novo.'
    : e instanceof FilesError ? e.message : 'Não foi possível concluir. Tente novamente.'
