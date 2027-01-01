import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { CriarConta, Entrar } from '../pages/Auth'
import { DeleteAccountDialog } from '../ui/DeleteAccountDialog'
import { AuthProvider } from './AuthProvider'
import { AuthContext, useAuth, type Auth } from './context'

beforeEach(() => {
  localStorage.clear()
  HTMLDialogElement.prototype.showModal = function () { this.open = true }
  HTMLDialogElement.prototype.close = function () { this.open = false }
})
afterEach(() => vi.unstubAllEnvs())
const auth = (x: object) => ({ mode: 'supabase', status: 'fora', user: null, configError: null, client: null, ...x }) as unknown as Auth
const show = (ui: React.ReactNode, value: Auth, path = '/') => { render(<MemoryRouter initialEntries={[path]}><AuthContext value={value}>{ui}</AuthContext></MemoryRouter>); return userEvent.setup() }

it('cadastro fechado não mostra o link; aberto mostra', () => {
  show(<Entrar />, auth({})); expect(screen.queryByRole('link', { name: 'Criar conta' })).toBeNull()
  vi.stubEnv('VITE_CADASTRO', 'aberto')
  show(<Entrar />, auth({})); expect(screen.getByRole('link', { name: 'Criar conta' })).toBeInTheDocument()
})
it('criar conta valida os campos e pede a confirmação do e-mail', async () => {
  vi.stubEnv('VITE_CADASTRO', 'aberto')
  const signUp = vi.fn(async () => ({ ok: true as const })); const u = show(<CriarConta />, auth({ signUp }))
  const go = () => u.click(screen.getByRole('button', { name: 'Criar conta' }))
  await go(); expect(screen.getByRole('alert')).toHaveTextContent('e-mail válido')
  await u.type(screen.getByLabelText('E-mail'), 'ana@exemplo.com'); await u.type(screen.getByLabelText('Senha'), 'fraca'); await go(); expect(screen.getByRole('alert')).toHaveTextContent('8 caracteres')
  await u.clear(screen.getByLabelText('Senha')); await u.type(screen.getByLabelText('Senha'), 'Senha1234'); await go(); expect(screen.getByRole('alert')).toHaveTextContent('não conferem'); expect(signUp).not.toHaveBeenCalled()
  await u.type(screen.getByLabelText('Repita a senha'), 'Senha1234'); await go()
  expect(signUp).toHaveBeenCalledWith('ana@exemplo.com', 'Senha1234'); expect(await screen.findByRole('status')).toHaveTextContent('ana@exemplo.com')
})
it('volta do e-mail: confirmado ou link vencido', () => {
  show(<Entrar />, auth({}), '/entrar?confirmado=1'); expect(screen.getByRole('status')).toHaveTextContent('E-mail confirmado')
  show(<Entrar />, auth({}), '/entrar?confirmado=1&error=access_denied'); expect(screen.getByRole('alert')).toHaveTextContent('expirou')
})
it('excluir conta exige a palavra e a senha', async () => {
  const deleteAccount = vi.fn(async (p: string) => (p === 'Certa123' ? { ok: true as const } : { ok: false as const, error: 'A senha não confere.' })); const done = vi.fn()
  const u = show(<DeleteAccountDialog email="a@b.c" onDone={done} onClose={() => {}} />, auth({ deleteAccount }))
  const go = () => u.click(screen.getByRole('button', { name: 'Excluir para sempre' }))
  await go(); expect(screen.getByRole('alert')).toHaveTextContent('EXCLUIR'); expect(deleteAccount).not.toHaveBeenCalled()
  await u.type(screen.getByLabelText('Digite EXCLUIR'), 'excluir'); await u.type(screen.getByLabelText('Sua senha'), 'errada'); await go(); expect(await screen.findByRole('alert')).toHaveTextContent('não confere'); expect(done).not.toHaveBeenCalled()
  await u.clear(screen.getByLabelText('Sua senha')); await u.type(screen.getByLabelText('Sua senha'), 'Certa123'); await go(); expect(done).toHaveBeenCalled()
})
it('senha errada não apaga; certa apaga arquivos, depois a conta, e sai', async () => {
  const log: string[] = []; let files = [{ name: 'x.pdf' }]
  const session = { user: { id: 'u1', email: 'a@b.c', user_metadata: {} } }
  const client = {
    auth: {
      getSession: async () => ({ data: { session }, error: null }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
      signInWithPassword: async ({ password }: { password: string }) => ({ error: password === 'Certa123' ? null : { message: 'Invalid login credentials' } }),
      signOut: async () => { log.push('sair'); return { error: null } },
    },
    storage: { from: (b: string) => ({
      list: async () => ({ data: b === 'arquivos' ? files : [], error: null }),
      remove: async (p: string[]) => { log.push(p.join()); files = []; return { data: p, error: null } },
    }) },
    rpc: async (n: string) => { log.push(n); return { error: null } },
  }
  function Probe() { const a = useAuth(); return <><p>{a.status}</p><button onClick={() => void a.deleteAccount('errada')}>errada</button><button onClick={() => void a.deleteAccount('Certa123')}>certa</button></> }
  render(<AuthProvider client={client as never}><Probe /></AuthProvider>); const u = userEvent.setup()
  await screen.findByText('dentro'); await u.click(screen.getByText('errada')); expect(log).toEqual([])
  await u.click(screen.getByText('certa')); expect(await screen.findByText('fora')).toBeInTheDocument()
  expect(log).toEqual(['u1/x.pdf', 'life_delete_account', 'sair']); expect(localStorage.getItem('life:conta')).toBeNull()
})
