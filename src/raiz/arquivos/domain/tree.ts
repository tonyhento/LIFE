import { compareNames, nameKey } from './names'
import type { Folder, FolderId } from './types'

/** Índice das pastas da conta para montar caminhos, resolver rotas e validar movimentos. */
export class FolderTree {
  readonly byId: Map<string, Folder>
  private readonly children: Map<string, Folder[]>

  constructor(folders: Folder[]) {
    this.byId = new Map(folders.map((f) => [f.id, f]))
    this.children = new Map()
    for (const f of folders) {
      const key = f.parentId ?? ''
      const list = this.children.get(key) ?? []
      list.push(f)
      this.children.set(key, list)
    }
    for (const list of this.children.values()) list.sort((a, b) => compareNames(a.name, b.name))
  }

  childrenOf(parentId: FolderId): Folder[] {
    return this.children.get(parentId ?? '') ?? []
  }

  /** Nomes do caminho até a pasta (sem a raiz). */
  namesOf(id: FolderId): string[] {
    const names: string[] = []
    let current = id ? this.byId.get(id) : undefined
    const guard = new Set<string>()
    while (current && !guard.has(current.id)) {
      guard.add(current.id)
      names.unshift(current.name)
      current = current.parentId ? this.byId.get(current.parentId) : undefined
    }
    return names
  }

  /** "/arquivos/Documentos/Contratos" */
  displayPath(id: FolderId): string {
    return ['/arquivos', ...this.namesOf(id)].join('/')
  }

  /** Rota do app para a pasta. */
  routeOf(id: FolderId): string {
    const names = this.namesOf(id)
    return ['/arquivos', ...names.map((n) => encodeURIComponent(n))].join('/')
  }

  /**
   * Resolve nomes (ex.: ["Documentos", "Contratos"]) em uma pasta.
   * `null` = raiz; `undefined` = não encontrada.
   */
  resolve(names: string[]): FolderId | undefined {
    let current: FolderId = null
    for (const name of names) {
      const next: Folder | undefined = this.childrenOf(current).find((f) => nameKey(f.name) === nameKey(name))
      if (!next) return undefined
      current = next.id
    }
    return current
  }

  /** `candidate` é a própria pasta `ancestor` ou está dentro dela? */
  isSelfOrDescendant(candidate: FolderId, ancestor: string): boolean {
    let current = candidate ? this.byId.get(candidate) : undefined
    const guard = new Set<string>()
    while (current && !guard.has(current.id)) {
      if (current.id === ancestor) return true
      guard.add(current.id)
      current = current.parentId ? this.byId.get(current.parentId) : undefined
    }
    return false
  }

  /** Todas as pastas em ordem de árvore, com profundidade (para listas de destino). */
  flatten(): Array<{ folder: Folder; depth: number }> {
    const out: Array<{ folder: Folder; depth: number }> = []
    const walk = (parent: FolderId, depth: number) => {
      for (const f of this.childrenOf(parent)) {
        out.push({ folder: f, depth })
        walk(f.id, depth + 1)
      }
    }
    walk(null, 0)
    return out
  }
}

/** Decodifica os segmentos de rota depois de /arquivos. */
export function namesFromSplat(splat: string | undefined): string[] {
  if (!splat) return []
  return splat
    .split('/')
    .filter(Boolean)
    .map((s) => {
      try {
        return decodeURIComponent(s)
      } catch {
        return s
      }
    })
}
