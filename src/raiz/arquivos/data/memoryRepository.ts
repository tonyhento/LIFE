import { nameKey, searchKey } from '../domain/names'
import { FolderTree } from '../domain/tree'
import { FilesError, MESSAGES, type FileItem, type Folder, type FolderId } from '../domain/types'
import type { FilesRepository, UploadInput } from './repository'

const now = () => new Date().toISOString()

/**
 * Implementação em memória, com as mesmas regras da migração.
 * Usada na pré-visualização local (dados somem ao recarregar) e nos testes.
 */
export class MemoryFilesRepository implements FilesRepository {
  private folders = new Map<string, Folder>()
  private files = new Map<string, FileItem>()
  private blobs = new Map<string, Blob>()
  private readonly owner: string

  constructor(owner = 'preview') {
    this.owner = owner
  }

  private nameTaken(parentId: FolderId, name: string, exclude?: string): boolean {
    const key = nameKey(name)
    for (const f of this.folders.values()) {
      if (f.parentId === parentId && f.id !== exclude && nameKey(f.name) === key) return true
    }
    for (const f of this.files.values()) {
      if (f.folderId === parentId && f.id !== exclude && nameKey(f.name) === key) return true
    }
    return false
  }

  private ensureParent(parentId: FolderId) {
    if (parentId !== null && !this.folders.has(parentId)) {
      throw new FilesError('nao_encontrado', MESSAGES.destino_nao_encontrado)
    }
  }

  private folder(id: string): Folder {
    const f = this.folders.get(id)
    if (!f) throw new FilesError('nao_encontrado', MESSAGES.nao_encontrado)
    return f
  }

  private file(id: string): FileItem {
    const f = this.files.get(id)
    if (!f) throw new FilesError('nao_encontrado', MESSAGES.nao_encontrado)
    return f
  }

  async listFolders() {
    return [...this.folders.values()].map((f) => ({ ...f }))
  }

  async listFiles(folderId: FolderId) {
    return [...this.files.values()].filter((f) => f.folderId === folderId).map((f) => ({ ...f }))
  }

  async listFavoriteFiles() {
    return [...this.files.values()].filter((f) => f.isFavorite).map((f) => ({ ...f }))
  }

  async listAllFiles() {
    return [...this.files.values()].map((f) => ({ ...f }))
  }

  async searchFiles(query: string) {
    const q = searchKey(query)
    return [...this.files.values()].filter((f) => searchKey(f.name).includes(q)).map((f) => ({ ...f }))
  }

  async createFolder(parentId: FolderId, name: string) {
    this.ensureParent(parentId)
    if (this.nameTaken(parentId, name)) throw new FilesError('nome_duplicado', MESSAGES.nome_duplicado)
    const t = now()
    const folder: Folder = { id: crypto.randomUUID(), parentId, name, isFavorite: false, createdAt: t, updatedAt: t }
    this.folders.set(folder.id, folder)
    return { ...folder }
  }

  async renameFolder(id: string, name: string) {
    const f = this.folder(id)
    if (this.nameTaken(f.parentId, name, id)) throw new FilesError('nome_duplicado', MESSAGES.nome_duplicado)
    Object.assign(f, { name, updatedAt: now() })
    return { ...f }
  }

  async moveFolder(id: string, parentId: FolderId) {
    const f = this.folder(id)
    this.ensureParent(parentId)
    const tree = new FolderTree([...this.folders.values()])
    if (parentId !== null && tree.isSelfOrDescendant(parentId, id)) {
      throw new FilesError('pasta_ciclo', MESSAGES.pasta_ciclo)
    }
    if (this.nameTaken(parentId, f.name, id)) throw new FilesError('nome_duplicado', MESSAGES.nome_duplicado)
    Object.assign(f, { parentId, updatedAt: now() })
    return { ...f }
  }

  async setFolderFavorite(id: string, favorite: boolean) {
    const f = this.folder(id)
    Object.assign(f, { isFavorite: favorite, updatedAt: now() })
    return { ...f }
  }

  async deleteFolder(id: string) {
    this.folder(id)
    const hasChildren =
      [...this.folders.values()].some((f) => f.parentId === id) || [...this.files.values()].some((f) => f.folderId === id)
    if (hasChildren) throw new FilesError('pasta_nao_vazia', MESSAGES.pasta_nao_vazia)
    this.folders.delete(id)
  }

  async uploadFile(folderId: FolderId, input: UploadInput) {
    this.ensureParent(folderId)
    if (this.nameTaken(folderId, input.name)) throw new FilesError('nome_duplicado', MESSAGES.nome_duplicado)
    const t = now()
    const id = crypto.randomUUID()
    const file: FileItem = {
      id,
      folderId,
      name: input.name,
      sizeBytes: input.blob.size,
      mimeType: input.mimeType,
      isFavorite: false,
      storagePath: `${this.owner}/${id}`,
      createdAt: t,
      updatedAt: t,
    }
    this.files.set(id, file)
    this.blobs.set(id, input.blob)
    return { ...file }
  }

  async renameFile(id: string, name: string) {
    const f = this.file(id)
    if (this.nameTaken(f.folderId, name, id)) throw new FilesError('nome_duplicado', MESSAGES.nome_duplicado)
    Object.assign(f, { name, updatedAt: now() })
    return { ...f }
  }

  async moveFile(id: string, folderId: FolderId) {
    const f = this.file(id)
    this.ensureParent(folderId)
    if (this.nameTaken(folderId, f.name, id)) throw new FilesError('nome_duplicado', MESSAGES.nome_duplicado)
    Object.assign(f, { folderId, updatedAt: now() })
    return { ...f }
  }

  async setFileFavorite(id: string, favorite: boolean) {
    const f = this.file(id)
    Object.assign(f, { isFavorite: favorite, updatedAt: now() })
    return { ...f }
  }

  async deleteFile(id: string) {
    this.file(id)
    this.files.delete(id)
    this.blobs.delete(id)
  }

  async fileUrl(file: FileItem) {
    const blob = this.blobs.get(file.id)
    if (!blob) throw new FilesError('nao_encontrado', MESSAGES.nao_encontrado)
    return URL.createObjectURL(blob)
  }
}
