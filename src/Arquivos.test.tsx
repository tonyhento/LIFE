/// <reference types="node" />
import type { PGlite } from '@electric-sql/pglite'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppRoutes } from './App'
import { AuthProvider } from './auth/AuthProvider'
import { addUser, createTestDb, RAIZ, TestClient } from './test/pgSupabase'

const A = '11111111-1111-1111-1111-111111111111'
const B = '22222222-2222-2222-2222-222222222222'

/** Mesmas tabelas, regras e isolamento do Raiz. Roda com as migrações dele ao lado (../2027). */
describe.skipIf(!RAIZ)('Arquivos com o banco do Raiz', () => {
  let db: PGlite; let a: TestClient
  beforeAll(async () => {
    db = await createTestDb(); await addUser(db, A, 'ana@exemplo.com'); await addUser(db, B, 'b@exemplo.com'); a = new TestClient(db, A)
    // pasta e trilha criadas "pelo Raiz"
    await a.from('folders').insert({ name: 'Documentos' }); await a.from('study_tracks').insert({ name: 'TypeScript' })
  }, 120_000)
  beforeEach(() => {
    window.scrollTo = vi.fn() as never; window.matchMedia = vi.fn(() => ({ matches: false })) as never
    HTMLDialogElement.prototype.showModal = function () { this.open = true }; HTMLDialogElement.prototype.close = function () { this.open = false }
  })
  const open = (client: TestClient) => {
    render(<MemoryRouter initialEntries={['/arquivos']}><AuthProvider client={client.asSupabase()}><AppRoutes /></AuthProvider></MemoryRouter>)
    return userEvent.setup()
  }

  it('o que o Raiz criou aparece, o envio grava nas mesmas tabelas e excluir avisa sobre Estudos', async () => {
    const u = open(a)
    await u.click(await screen.findByRole('link', { name: 'Abrir pasta Documentos' })); await screen.findByText(/Pasta vazia/)
    await u.upload(screen.getByTestId('upload'), new File(['conteúdo'], 'apostila.pdf', { type: 'application/pdf' }))
    await screen.findByRole('button', { name: 'Abrir apostila.pdf' })
    const [row] = (await db.query<{ id: string; name: string; storage_path: string; pasta: string; owner_id: string }>('select f.id, f.name, f.storage_path, f.owner_id, d.name as pasta from public.files f join public.folders d on d.id = f.folder_id')).rows
    expect(row).toMatchObject({ name: 'apostila.pdf', pasta: 'Documentos', owner_id: A, storage_path: `${A}/${row.id}` }); expect(a.objects).toContain(row.storage_path)

    const win = { opener: {}, location: { href: '' }, close: vi.fn() }; vi.spyOn(window, 'open').mockReturnValue(win as never)
    await u.click(screen.getByRole('button', { name: 'Abrir apostila.pdf' })); await waitFor(() => expect(win.location.href).toContain(row.storage_path)); expect(win.opener).toBeNull()

    const track = (await db.query<{ id: string }>('select id from public.study_tracks')).rows[0].id
    expect((await a.from('study_materials').insert({ track_id: track, file_id: row.id })).error).toBeNull()
    await u.click(screen.getByRole('button', { name: 'Ações de apostila.pdf' })); const d = within(screen.getByRole('dialog', { name: 'apostila.pdf' }))
    await u.click(d.getByRole('button', { name: 'Excluir' })); expect(await d.findByText(/É material de TypeScript, em Estudos/)).toBeInTheDocument()
    await u.click(d.getByRole('button', { name: 'Confirmar exclusão' })); await screen.findByText(/Pasta vazia/)
    expect((await db.query('select 1 from public.files')).rows).toHaveLength(0); expect(a.objects.size).toBe(0)
    expect((await db.query('select 1 from public.study_tracks')).rows).toHaveLength(1)
  }, 30_000)

  it('outra conta não vê as pastas', async () => {
    cleanup(); localStorage.clear(); open(new TestClient(db, B))
    expect(await screen.findByText(/Pasta vazia/)).toBeInTheDocument(); expect(screen.queryByText('Documentos')).toBeNull()
  })
})
