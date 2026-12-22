import { describe, expect, it } from 'vitest'
import { fileKind, filesStats, folderSummary, visibleRows } from './stats'
import { FolderTree } from './tree'
import type { FileItem, Folder } from './types'

const folder = (id: string, parentId: string | null, name: string): Folder => ({ id, parentId, name, isFavorite: false, createdAt: '', updatedAt: '' })
const file = (id: string, folderId: string | null, name: string, mimeType: string | null, sizeBytes = 100): FileItem => ({
  id, folderId, name, mimeType, sizeBytes, isFavorite: false, storagePath: `u/${id}`, createdAt: '', updatedAt: '',
})

const tree = new FolderTree([folder('d', null, 'Documentos'), folder('c', 'd', 'Contratos'), folder('x', 'c', 'Antigos'), folder('i', null, 'Imagens')])

describe('contagens de Arquivos', () => {
  it('total inclui subpastas; tipos dos arquivos diretos; espaço usado', () => {
    const st = filesStats(tree, [
      file('1', 'c', 'a.pdf', 'application/pdf', 1000),
      file('2', 'c', 'b.pdf', 'application/pdf', 1000),
      file('3', 'c', 'c.docx', null, 500),
      file('4', 'x', 'd.jpg', 'image/jpeg', 200),
      file('5', null, 'raiz.txt', 'text/plain', 10),
    ])
    expect(st.byFolder.get('d')).toEqual({ files: 0, folders: 1, total: 4, kinds: [] })
    expect(st.byFolder.get('c')).toEqual({ files: 3, folders: 1, total: 4, kinds: ['PDF', 'DOC'] })
    expect(st.byFolder.get('x')?.total).toBe(1)
    expect(st.rootFiles).toBe(1)
    expect(st.totalFiles).toBe(5)
    expect(st.totalBytes).toBe(2710)
  })

  it('resumo e tipo do arquivo', () => {
    expect(folderSummary({ files: 0, folders: 0 })).toBe('vazia')
    expect(folderSummary({ files: 1, folders: 2 })).toBe('2 pastas · 1 arquivo')
    expect(fileKind({ name: 'planilha.XLSX', mimeType: null })).toBe('XLS')
    expect(fileKind({ name: 'foto', mimeType: 'image/png' })).toBe('IMG')
    expect(fileKind({ name: 'x.zip', mimeType: 'application/zip' })).toBe('ARQ')
  })

  it('árvore abre só o caminho da pasta aberta', () => {
    expect(visibleRows(tree, null).map((r) => r.folder.name)).toEqual(['Documentos', 'Imagens'])
    expect(visibleRows(tree, 'c').map((r) => `${r.depth}:${r.folder.name}`)).toEqual(['0:Documentos', '1:Contratos', '2:Antigos', '0:Imagens'])
  })
})
