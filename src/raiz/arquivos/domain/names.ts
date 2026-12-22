import { FilesError } from './types'

export const MAX_NAME_LENGTH = 120

/**
 * Valida e normaliza o nome de uma pasta ou arquivo.
 * Mesmas regras de `public.is_valid_item_name` (migração da etapa 2).
 * Retorna o nome sem espaços nas pontas ou lança FilesError('nome_invalido').
 */
export function validateItemName(raw: string): string {
  const name = raw.trim()
  if (!name) throw new FilesError('nome_invalido', 'Informe um nome.')
  if (name.length > MAX_NAME_LENGTH) {
    throw new FilesError('nome_invalido', `Use no máximo ${MAX_NAME_LENGTH} caracteres.`)
  }
  if (name === '.' || name === '..') throw new FilesError('nome_invalido', 'Os nomes "." e ".." são reservados.')
  if (name.includes('/') || name.includes('\\')) {
    throw new FilesError('nome_invalido', 'O nome não pode conter "/" nem "\\".')
  }
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(name)) throw new FilesError('nome_invalido', 'O nome tem caracteres inválidos.')
  return name
}

/** Chave de comparação de nomes: sem diferenciar maiúsculas (igual ao lower() do banco). */
export function nameKey(name: string): string {
  return name.toLowerCase()
}

/** Normalização para busca: minúsculas e sem acentos. */
export function searchKey(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
}

export function compareNames(a: string, b: string): number {
  return a.localeCompare(b, 'pt-BR', { sensitivity: 'base', numeric: true })
}
