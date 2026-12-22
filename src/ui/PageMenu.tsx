import { createContext, use, useEffect, type RefObject } from 'react'

/** O que o botão + do celular oferece numa página. */
export interface PageMenu {
  title: string
  actions: { label: string; run(): void }[]
  /** Partes da página, quando ela tem abas. */
  sections?: { label: string; to: string; current: boolean }[]
}
export const PageMenuContext = createContext<RefObject<PageMenu | null>>({ current: null })

/** A página aberta diz o que o + faz nela. Sem isso (ou com `null`), o + abre a anotação rápida. */
export function usePageMenu(menu: PageMenu | null) {
  const ref = use(PageMenuContext)
  useEffect(() => {
    ref.current = menu
    return () => { if (ref.current === menu) ref.current = null }
  })
}
