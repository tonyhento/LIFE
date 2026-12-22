export type Theme = 'escuro' | 'claro'
const KEY = 'life:tema'
export function savedTheme(): Theme {
  try { return localStorage.getItem(KEY) === 'claro' ? 'claro' : 'escuro' } catch { return 'escuro' }
}
export function applyTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'claro' ? '#e9eeee' : '#11181d')
  try { localStorage.setItem(KEY, theme) } catch { /* navegação privada */ }
}
