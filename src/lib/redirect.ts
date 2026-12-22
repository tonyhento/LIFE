/** Só caminhos internos: evita redirecionamento aberto depois do login. */
export function safeRedirect(value: string | null | undefined): string {
  const t = value?.trim() ?? ''
  // eslint-disable-next-line no-control-regex
  if (!t.startsWith('/') || t.startsWith('//') || t.includes('\\') || /[\u0000-\u001f]/.test(t) || t.startsWith('/entrar')) return '/'
  return t
}
