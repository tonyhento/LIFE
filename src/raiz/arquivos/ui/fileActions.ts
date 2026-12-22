import type { FileItem } from '../domain/types'
import type { FilesService } from '../service'

/** Abre uma janela já no clique (evita bloqueio de pop-up) e carrega a URL assinada depois. */
export async function openFile(service: FilesService, file: FileItem) {
  const win = window.open('', '_blank')
  try {
    const url = await service.fileUrl(file, false)
    if (win) {
      win.opener = null
      win.location.href = url
    } else {
      window.location.href = url
    }
  } catch (error) {
    win?.close()
    throw error
  }
}

export async function downloadFile(service: FilesService, file: FileItem) {
  const url = await service.fileUrl(file, true)
  const a = document.createElement('a')
  a.href = url
  a.download = file.name
  a.rel = 'noopener'
  document.body.appendChild(a)
  a.click()
  a.remove()
}
