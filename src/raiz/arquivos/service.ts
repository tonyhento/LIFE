import type { FilesRepository } from './data/repository'
import { nameKey, searchKey, validateItemName } from './domain/names'
import { FolderTree } from './domain/tree'
import { FilesError, MAX_FILE_BYTES, MESSAGES, type FileItem, type Folder, type FolderId } from './domain/types'

export interface FolderView {
  tree: FolderTree
  folderId: FolderId
  folders: Folder[]
  files: FileItem[]
}

export interface SearchResult {
  tree: FolderTree
  folders: Folder[]
  files: FileItem[]
}

/**
 * Operações de Arquivos usadas pela interface E pelo terminal.
 * O botão "Nova pasta" e o comando `mkdir` chamam o mesmo `createFolder`,
 * então passam pelas mesmas validações (e o banco confere de novo).
 */
export class FilesService {
  readonly repo: FilesRepository
  private listeners = new Set<() => void>()

  constructor(repo: FilesRepository) {
    this.repo = repo
  }

  /** Avisa as telas abertas quando algo muda (ex.: mkdir no terminal). */
  subscribe(listener: () => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  private emit() {
    for (const listener of this.listeners) listener()
  }

  private async mutate<T>(op: () => Promise<T>): Promise<T> {
    const result = await op()
    this.emit()
    return result
  }

  async tree(): Promise<FolderTree> {
    return new FolderTree(await this.repo.listFolders())
  }

  /** Árvore e todos os arquivos da conta (contagens por pasta e espaço usado). */
  async overview(): Promise<{ tree: FolderTree; files: FileItem[] }> {
    const [tree, files] = await Promise.all([this.tree(), this.repo.listAllFiles()])
    return { tree, files }
  }

  async loadFolder(folderId: FolderId): Promise<FolderView> {
    const [tree, files] = await Promise.all([this.tree(), this.repo.listFiles(folderId)])
    if (folderId !== null && !tree.byId.has(folderId)) throw new FilesError('nao_encontrado', MESSAGES.nao_encontrado)
    return { tree, folderId, folders: tree.childrenOf(folderId), files }
  }

  private async assertNameFree(parentId: FolderId, name: string, excludeId?: string) {
    const [folders, files] = await Promise.all([this.repo.listFolders(), this.repo.listFiles(parentId)])
    const key = nameKey(name)
    const taken =
      folders.some((f) => f.parentId === parentId && f.id !== excludeId && nameKey(f.name) === key) ||
      files.some((f) => f.id !== excludeId && nameKey(f.name) === key)
    if (taken) throw new FilesError('nome_duplicado', MESSAGES.nome_duplicado)
  }

  // ---------------------------------------------------------------- pastas

  async createFolder(parentId: FolderId, rawName: string): Promise<Folder> {
    const name = validateItemName(rawName)
    await this.assertNameFree(parentId, name)
    return this.mutate(() => this.repo.createFolder(parentId, name))
  }

  async renameFolder(folder: Folder, rawName: string): Promise<Folder> {
    const name = validateItemName(rawName)
    if (name === folder.name) return folder
    await this.assertNameFree(folder.parentId, name, folder.id)
    return this.mutate(() => this.repo.renameFolder(folder.id, name))
  }

  async moveFolder(folder: Folder, parentId: FolderId): Promise<Folder> {
    if (parentId === folder.parentId) return folder
    const tree = await this.tree()
    if (parentId !== null && tree.isSelfOrDescendant(parentId, folder.id)) {
      throw new FilesError('pasta_ciclo', MESSAGES.pasta_ciclo)
    }
    await this.assertNameFree(parentId, folder.name, folder.id)
    return this.mutate(() => this.repo.moveFolder(folder.id, parentId))
  }

  setFolderFavorite(folder: Folder, favorite: boolean) {
    return this.mutate(() => this.repo.setFolderFavorite(folder.id, favorite))
  }

  deleteFolder(folder: Folder) {
    return this.mutate(() => this.repo.deleteFolder(folder.id))
  }

  // -------------------------------------------------------------- arquivos

  /** Gera "nome (2).ext" quando o nome já existe na pasta. */
  private async availableName(folderId: FolderId, name: string): Promise<string> {
    const [folders, files] = await Promise.all([this.repo.listFolders(), this.repo.listFiles(folderId)])
    const used = new Set([
      ...folders.filter((f) => f.parentId === folderId).map((f) => nameKey(f.name)),
      ...files.map((f) => nameKey(f.name)),
    ])
    if (!used.has(nameKey(name))) return name
    const dot = name.lastIndexOf('.')
    const base = dot > 0 ? name.slice(0, dot) : name
    const ext = dot > 0 ? name.slice(dot) : ''
    for (let i = 2; i < 1000; i++) {
      const candidate = `${base} (${i})${ext}`
      if (!used.has(nameKey(candidate))) return candidate
    }
    throw new FilesError('nome_duplicado', MESSAGES.nome_duplicado)
  }

  async uploadFile(folderId: FolderId, file: File): Promise<FileItem> {
    if (file.size > MAX_FILE_BYTES) throw new FilesError('arquivo_grande', 'O arquivo passa do limite de 50 MB.')
    const name = await this.availableName(folderId, validateItemName(file.name))
    return this.mutate(() => this.repo.uploadFile(folderId, { blob: file, name, mimeType: file.type || null }))
  }

  async renameFile(file: FileItem, rawName: string): Promise<FileItem> {
    const name = validateItemName(rawName)
    if (name === file.name) return file
    await this.assertNameFree(file.folderId, name, file.id)
    return this.mutate(() => this.repo.renameFile(file.id, name))
  }

  async moveFile(file: FileItem, folderId: FolderId): Promise<FileItem> {
    if (folderId === file.folderId) return file
    await this.assertNameFree(folderId, file.name, file.id)
    return this.mutate(() => this.repo.moveFile(file.id, folderId))
  }

  setFileFavorite(file: FileItem, favorite: boolean) {
    return this.mutate(() => this.repo.setFileFavorite(file.id, favorite))
  }

  deleteFile(file: FileItem) {
    return this.mutate(() => this.repo.deleteFile(file.id))
  }

  fileUrl(file: FileItem, download: boolean) {
    return this.repo.fileUrl(file, download)
  }

  // ---------------------------------------------------- busca e favoritos

  async search(query: string): Promise<SearchResult> {
    const q = query.trim()
    const tree = await this.tree()
    if (!q) return { tree, folders: [], files: [] }
    const key = searchKey(q)
    const folders = [...tree.byId.values()].filter((f) => searchKey(f.name).includes(key))
    const files = await this.repo.searchFiles(q)
    return { tree, folders, files }
  }

  /**
   * Arquivos para escolher como material: filtra pelo nome do arquivo OU pelo
   * caminho da pasta (ex.: "testando" acha os arquivos da pasta Testando).
   * Busca vazia devolve todos, os mais recentes primeiro.
   */
  async pickFiles(query: string): Promise<SearchResult> {
    const [tree, files] = await Promise.all([this.tree(), this.repo.listAllFiles()])
    const key = searchKey(query.trim())
    const list = files
      .filter((f) => !key || searchKey(f.name).includes(key) || searchKey(tree.displayPath(f.folderId)).includes(key))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    return { tree, folders: [], files: list }
  }

  async favorites(): Promise<SearchResult> {
    const [tree, files] = await Promise.all([this.tree(), this.repo.listFavoriteFiles()])
    return { tree, folders: [...tree.byId.values()].filter((f) => f.isFavorite), files }
  }
}

export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  const units = ['KB', 'MB', 'GB']
  let value = bytes / 1024
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit++
  }
  return `${value.toLocaleString('pt-BR', { maximumFractionDigits: value < 10 ? 1 : 0 })} ${units[unit]}`
}
