/// <reference types="vite/client" />
interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL?: string
  readonly VITE_SUPABASE_PUBLISHABLE_KEY?: string
  /** "testes" mostra o aviso de banco de testes. */
  readonly VITE_AMBIENTE?: string
}
