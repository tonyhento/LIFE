// Transforma uma cópia baixada em Perfil > Cópia de segurança num arquivo SQL, para
// recolocar os dados num banco que já tem as mesmas migrações (ex.: um projeto novo).
//
//   node scripts/restaurar-copia.mjs life-copia-2027-01-31.json ID_DA_CONTA
//
// Grava restaurar.sql na pasta atual.
// ID_DA_CONTA: Authentication > Users, no projeto de DESTINO. Rode o SQL no SQL Editor dele.
// Só acrescenta: linhas que já existem lá são mantidas. Arquivos enviados (Storage) não fazem
// parte da cópia, então `files` e `study_materials` ficam de fora.
import { randomBytes } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const SKIP = ['profiles', 'files', 'study_materials']

export function toSql(copy, uid) {
  if (copy?.formato !== 'life-copia' || copy.versao !== 1) throw new Error('Este arquivo não é uma cópia do LIFE.')
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(uid ?? '')) throw new Error('Informe o ID da conta de destino (Authentication > Users).')
  const quote = (rows) => {
    const tag = `$c${randomBytes(8).toString('hex')}$`
    return `${tag}${JSON.stringify(rows)}${tag}::jsonb`
  }
  const out = [
    '-- Cópia de ' + copy.geradoEm,
    'begin;',
    // sem gatilhos nem ordem entre tabelas: as linhas voltam exatamente como estavam
    "set local session_replication_role = 'replica';",
  ]
  for (const [table, rows] of Object.entries(copy.tabelas)) {
    if (!/^[a-z_]+$/.test(table)) throw new Error('Tabela inesperada: ' + table)
    if (SKIP.includes(table) || !rows.length) continue
    const cols = Object.keys(rows[0])
    if (!cols.every((c) => /^[a-z0-9_]+$/.test(c))) throw new Error('Coluna inesperada em ' + table)
    const list = cols.join(', ')
    const mine = rows.map((r) => ('owner_id' in r ? { ...r, owner_id: uid } : r))
    out.push(`insert into public.${table} (${list}) select ${list} from jsonb_populate_recordset(null::public.${table}, ${quote(mine)}) on conflict do nothing;`)
  }
  const p = copy.tabelas.profiles?.[0]
  if (p?.display_name) out.push(`update public.profiles set display_name = (${quote({ n: p.display_name })} ->> 'n') where id = '${uid}';`)
  out.push('commit;')
  return out.join('\n') + '\n'
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [file, uid] = process.argv.slice(2)
  try {
    if (!file) throw new Error('Uso: node scripts/restaurar-copia.mjs ARQUIVO.json ID_DA_CONTA')
    // grava direto: o redirecionamento do PowerShell estraga os acentos
    writeFileSync('restaurar.sql', toSql(JSON.parse(readFileSync(file, 'utf8')), uid))
    console.log('Pronto: restaurar.sql')
  } catch (e) {
    console.error(e.message)
    process.exit(1)
  }
}
