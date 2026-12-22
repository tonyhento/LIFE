import { createContext, use, useMemo, type ReactNode } from 'react'
import { useAuth } from '../auth/context'
import { MemoryFilesRepository } from '../raiz/arquivos/data/memoryRepository'
import { SupabaseFilesRepository } from '../raiz/arquivos/data/supabaseRepository'
import { FilesService } from '../raiz/arquivos/service'

const FilesContext = createContext<FilesService | null>(null)
export function useFiles(): FilesService {
  const v = use(FilesContext)
  if (!v) throw new Error('useFiles fora do FilesProvider')
  return v
}

/** Os mesmos arquivos do Raiz. Na demonstração, ficam só na memória desta aba. */
export function FilesProvider({ children }: { children: ReactNode }) {
  const { client, mode, user } = useAuth()
  const uid = user!.id
  const service = useMemo(
    () => new FilesService(mode === 'supabase' && client ? new SupabaseFilesRepository(client, uid) : new MemoryFilesRepository(uid)),
    [client, mode, uid],
  )
  return <FilesContext value={service}>{children}</FilesContext>
}
