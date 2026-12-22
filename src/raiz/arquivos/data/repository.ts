import type { FileItem, Folder, FolderId } from '../domain/types'

export interface UploadInput {
  /** Conteúdo do arquivo */
  blob: Blob
  /** Nome já validado */
  name: string
  mimeType: string | null
}

/**
 * Acesso aos dados de Arquivos. Duas implementações:
 * - `SupabaseFilesRepository`: banco + Storage, regras garantidas pela migração;
 * - `MemoryFilesRepository`: pré-visualização local e testes, com as mesmas regras.
 * Erros de regra saem como FilesError.
 */
export interface FilesRepository {
  listFolders(): Promise<Folder[]>
  listFiles(folderId: FolderId): Promise<FileItem[]>
  listFavoriteFiles(): Promise<FileItem[]>
  searchFiles(query: string): Promise<FileItem[]>
  /** Todos os arquivos da conta (para escolher materiais em Estudos). */
  listAllFiles(): Promise<FileItem[]>

  createFolder(parentId: FolderId, name: string): Promise<Folder>
  renameFolder(id: string, name: string): Promise<Folder>
  moveFolder(id: string, parentId: FolderId): Promise<Folder>
  setFolderFavorite(id: string, favorite: boolean): Promise<Folder>
  deleteFolder(id: string): Promise<void>

  uploadFile(folderId: FolderId, input: UploadInput): Promise<FileItem>
  renameFile(id: string, name: string): Promise<FileItem>
  moveFile(id: string, folderId: FolderId): Promise<FileItem>
  setFileFavorite(id: string, favorite: boolean): Promise<FileItem>
  deleteFile(id: string): Promise<void>
  /** URL temporária para abrir (download=false) ou baixar o arquivo. */
  fileUrl(file: FileItem, download: boolean): Promise<string>
}
