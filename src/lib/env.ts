/**
 * Variáveis públicas do Supabase (mesma regra do Raiz): o navegador só recebe a
 * chave pública. Chaves administrativas ignoram as políticas de acesso e são recusadas.
 */
export type SupabaseEnv =
  | { status: 'ok'; url: string; key: string }
  | { status: 'missing' }
  | { status: 'invalid'; reason: string }

function jwtRole(token: string): string | null {
  const parts = token.split('.')
  if (parts.length !== 3) return null
  try {
    const payload = JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/'))) as { role?: unknown }
    return typeof payload.role === 'string' ? payload.role : null
  } catch {
    return null
  }
}

export function readSupabaseEnv(raw: { VITE_SUPABASE_URL?: string; VITE_SUPABASE_PUBLISHABLE_KEY?: string }): SupabaseEnv {
  const url = raw.VITE_SUPABASE_URL?.trim() ?? ''
  const key = raw.VITE_SUPABASE_PUBLISHABLE_KEY?.trim() ?? ''
  if (!url && !key) return { status: 'missing' }
  if (!url) return { status: 'invalid', reason: 'VITE_SUPABASE_URL está vazia.' }
  if (!key) return { status: 'invalid', reason: 'VITE_SUPABASE_PUBLISHABLE_KEY está vazia.' }
  if (!URL.canParse(url) || !/^https?:$/.test(new URL(url).protocol)) {
    return { status: 'invalid', reason: 'VITE_SUPABASE_URL não é uma URL válida.' }
  }
  if (key.startsWith('sb_secret_') || jwtRole(key) === 'service_role') {
    return { status: 'invalid', reason: 'A chave configurada é administrativa. Use a chave pública (publishable ou anon).' }
  }
  return { status: 'ok', url: new URL(url).origin, key }
}

/** Aviso permanente na tela, para nunca confundir o banco de testes com o de verdade. */
export const isTestDatabase = import.meta.env.VITE_AMBIENTE === 'testes'
/** Mostra "Criar conta". Quem decide de verdade é o Supabase (Allow new users to sign up). */
export const signupOpen = () => import.meta.env.VITE_CADASTRO === 'aberto'
/** O banco próprio não tem o serviço de arquivos do Supabase (só o Raiz enviava arquivos). */
export const hasUploads = () => import.meta.env.VITE_ARQUIVOS !== 'nao'
/** Endereço novo do LIFE: com ele, esta publicação só avisa da mudança e não abre mais o app. */
export function newAddress(raw = import.meta.env.VITE_NOVO_ENDERECO): string | null {
  const url = raw?.trim() ?? ''
  return URL.canParse(url) && new URL(url).protocol === 'https:' ? new URL(url).href : null
}
export const supabaseEnv = readSupabaseEnv(import.meta.env)
