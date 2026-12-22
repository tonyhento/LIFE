/** Raiz de /arquivos (parent_id / folder_id nulos no banco). */
export const ROOT = null
export type FolderId = string | null

export interface Folder {
  id: string
  parentId: FolderId
  name: string
  isFavorite: boolean
  createdAt: string
  updatedAt: string
}

export interface FileItem {
  id: string
  folderId: FolderId
  name: string
  sizeBytes: number
  mimeType: string | null
  isFavorite: boolean
  /** Caminho fixo no Storage: <owner_id>/<id>. Não muda ao renomear ou mover. */
  storagePath: string
  createdAt: string
  updatedAt: string
}

export type FilesErrorCode =
  | 'nome_invalido'
  | 'nome_duplicado'
  | 'pasta_ciclo'
  | 'nao_encontrado'
  | 'pasta_nao_vazia'
  | 'arquivo_grande'
  | 'falha'

/** Erro de domínio com mensagem pronta para a interface e para o terminal. */
export class FilesError extends Error {
  readonly code: FilesErrorCode
  constructor(code: FilesErrorCode, message: string) {
    super(message)
    this.name = 'FilesError'
    this.code = code
  }
}

export const MESSAGES = {
  nome_duplicado: 'Já existe um item com esse nome nesta pasta.',
  pasta_ciclo: 'Uma pasta não pode ir para dentro dela mesma ou de uma subpasta.',
  nao_encontrado: 'Pasta ou arquivo não encontrado.',
  pasta_nao_vazia: 'A pasta não está vazia. Mova ou exclua o conteúdo antes.',
  destino_nao_encontrado: 'Pasta de destino não encontrada.',
  falha: 'Não foi possível concluir a operação. Tente novamente.',
} as const

/** Limite do bucket "arquivos" (50 MB), igual ao da migração. */
export const MAX_FILE_BYTES = 50 * 1024 * 1024
