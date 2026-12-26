import { useCallback, useSyncExternalStore } from 'react'
export function useMedia(query: string): boolean {
  const subscribe = useCallback((fn: () => void) => {
    const m = window.matchMedia(query)
    m.addEventListener?.('change', fn)
    return () => m.removeEventListener?.('change', fn)
  }, [query])
  return useSyncExternalStore(subscribe, () => window.matchMedia(query).matches)
}
/** Mesmo limite do styles.css. */
export const PHONE = '(max-width: 899px)'
