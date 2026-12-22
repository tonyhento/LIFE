import type { PostgrestError, SupabaseClient } from '@supabase/supabase-js'
import { FilesError, MESSAGES, type FileItem, type Folder, type FolderId } from '../domain/types'
import type { FilesRepository, UploadInput } from './repository'

const BUCKET = 'arquivos'
const FOLDER_COLS = 'id, parent_id, name, is_favorite, created_at, updated_at'
const FILE_COLS = 'id, folder_id, name, size_bytes, mime_type, is_favorite, storage_path, created_at, updated_at'

interface FolderRow {
  id: string
  parent_id: string | null
  name: string
  is_favorite: boolean
  created_at: string
  updated_at: string
}

interface FileRow {
  id: string
  folder_id: string | null
  name: string
  size_bytes: number
  mime_type: string | null
  is_favorite: boolean
  storage_path: string
  created_at: string
  updated_at: string
}

const toFolder = (r: FolderRow): Folder => ({
  id: r.id,
  parentId: r.parent_id,
  name: r.name,
  isFavorite: r.is_favorite,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
})

const toFile = (r: FileRow): FileItem => ({
  id: r.id,
  folderId: r.folder_id,
  name: r.name,
  sizeBytes: Number(r.size_bytes),
  mimeType: r.mime_type,
  isFavorite: r.is_favorite,
  storagePath: r.storage_path,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
})

type Context = 'write' | 'delete'

/** Traduz erros do PostgREST/Postgres para os erros de domínio. */
export function mapDbError(error: Pick<PostgrestError, 'code' | 'message'>, context: Context = 'write'): FilesError {
  const { code, message } = error
  if (code === '23505' || message.includes('nome_duplicado')) {
    return new FilesError('nome_duplicado', MESSAGES.nome_duplicado)
  }
  if (message.includes('pasta_ciclo') || message.includes('folders_not_own_parent')) {
    return new FilesError('pasta_ciclo', MESSAGES.pasta_ciclo)
  }
  if (code === '23514') return new FilesError('nome_invalido', 'Nome inválido.')
  if (code === '23503') {
    return context === 'delete'
      ? new FilesError('pasta_nao_vazia', MESSAGES.pasta_nao_vazia)
      : new FilesError('nao_encontrado', MESSAGES.destino_nao_encontrado)
  }
  if (code === 'PGRST116') return new FilesError('nao_encontrado', MESSAGES.nao_encontrado)
  return new FilesError('falha', MESSAGES.falha)
}

function escapeLike(text: string): string {
  return text.replace(/[\\%_]/g, (c) => `\\${c}`)
}

export class SupabaseFilesRepository implements FilesRepository {
  private readonly client: SupabaseClient
  private readonly userId: string

  constructor(client: SupabaseClient, userId: string) {
    this.client = client
    this.userId = userId
  }

  private async updateFolder(id: string, patch: Partial<FolderRow>): Promise<Folder> {
    const { data, error } = await this.client.from('folders').update(patch).eq('id', id).select(FOLDER_COLS).single()
    if (error) throw mapDbError(error)
    return toFolder(data as FolderRow)
  }

  private async updateFile(id: string, patch: Partial<FileRow>): Promise<FileItem> {
    const { data, error } = await this.client.from('files').update(patch).eq('id', id).select(FILE_COLS).single()
    if (error) throw mapDbError(error)
    return toFile(data as FileRow)
  }

  async listFolders() {
    const { data, error } = await this.client.from('folders').select(FOLDER_COLS)
    if (error) throw mapDbError(error)
    return (data as FolderRow[]).map(toFolder)
  }

  async listFiles(folderId: FolderId) {
    const query = this.client.from('files').select(FILE_COLS)
    const { data, error } = folderId === null ? await query.is('folder_id', null) : await query.eq('folder_id', folderId)
    if (error) throw mapDbError(error)
    return (data as FileRow[]).map(toFile)
  }

  async listFavoriteFiles() {
    const { data, error } = await this.client.from('files').select(FILE_COLS).eq('is_favorite', true)
    if (error) throw mapDbError(error)
    return (data as FileRow[]).map(toFile)
  }

  async listAllFiles() {
    const { data, error } = await this.client.from('files').select(FILE_COLS).order('updated_at', { ascending: false }).limit(1000)
    if (error) throw mapDbError(error)
    return (data as FileRow[]).map(toFile)
  }

  async searchFiles(query: string) {
    const { data, error } = await this.client
      .from('files')
      .select(FILE_COLS)
      .ilike('name', `%${escapeLike(query)}%`)
      .limit(200)
    if (error) throw mapDbError(error)
    return (data as FileRow[]).map(toFile)
  }

  async createFolder(parentId: FolderId, name: string) {
    const { data, error } = await this.client
      .from('folders')
      .insert({ parent_id: parentId, name })
      .select(FOLDER_COLS)
      .single()
    if (error) throw mapDbError(error)
    return toFolder(data as FolderRow)
  }

  renameFolder(id: string, name: string) {
    return this.updateFolder(id, { name })
  }

  moveFolder(id: string, parentId: FolderId) {
    return this.updateFolder(id, { parent_id: parentId })
  }

  setFolderFavorite(id: string, favorite: boolean) {
    return this.updateFolder(id, { is_favorite: favorite })
  }

  async deleteFolder(id: string) {
    const { data, error } = await this.client.from('folders').delete().eq('id', id).select('id')
    if (error) throw mapDbError(error, 'delete')
    if (!data?.length) throw new FilesError('nao_encontrado', MESSAGES.nao_encontrado)
  }

  async uploadFile(folderId: FolderId, input: UploadInput) {
    const id = crypto.randomUUID()
    const path = `${this.userId}/${id}`
    const upload = await this.client.storage
      .from(BUCKET)
      .upload(path, input.blob, { contentType: input.mimeType ?? undefined, upsert: false })
    if (upload.error) {
      const msg = upload.error.message.toLowerCase()
      if (msg.includes('size') || msg.includes('too large')) {
        throw new FilesError('arquivo_grande', 'O arquivo passa do limite de 50 MB.')
      }
      throw new FilesError('falha', 'Não foi possível enviar o arquivo.')
    }

    const { data, error } = await this.client
      .from('files')
      .insert({ id, folder_id: folderId, name: input.name, size_bytes: input.blob.size, mime_type: input.mimeType })
      .select(FILE_COLS)
      .single()
    if (error) {
      // Desfaz o envio para não deixar conteúdo sem registro.
      await this.client.storage.from(BUCKET).remove([path])
      throw mapDbError(error)
    }
    return toFile(data as FileRow)
  }

  renameFile(id: string, name: string) {
    return this.updateFile(id, { name })
  }

  moveFile(id: string, folderId: FolderId) {
    return this.updateFile(id, { folder_id: folderId })
  }

  setFileFavorite(id: string, favorite: boolean) {
    return this.updateFile(id, { is_favorite: favorite })
  }

  async deleteFile(id: string) {
    const { data, error } = await this.client.from('files').delete().eq('id', id).select('storage_path')
    if (error) throw mapDbError(error, 'delete')
    const row = data?.[0] as { storage_path: string } | undefined
    if (!row) throw new FilesError('nao_encontrado', MESSAGES.nao_encontrado)
    const { error: storageError } = await this.client.storage.from(BUCKET).remove([row.storage_path])
    if (storageError) console.warn('Arquivo removido do banco, mas não do Storage:', row.storage_path)
  }

  async fileUrl(file: FileItem, download: boolean) {
    const { data, error } = await this.client.storage
      .from(BUCKET)
      .createSignedUrl(file.storagePath, 60, download ? { download: file.name } : undefined)
    if (error || !data) throw new FilesError('falha', 'Não foi possível abrir o arquivo.')
    return data.signedUrl
  }
}
