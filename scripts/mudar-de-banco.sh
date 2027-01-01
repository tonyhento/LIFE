#!/usr/bin/env bash
# Copia as contas (com a senha embaralhada) e todos os dados do LIFE de um
# Supabase para outro Postgres que já tenha o login (GoTrue) e as migrações.
#
#   DESTINO="postgresql:///life_ensaio" bash scripts/mudar-de-banco.sh
#
# - Só LÊ a origem, numa foto única do banco.
# - O destino precisa estar sem contas e sem dados. Tudo entra numa transação:
#   se algo falhar ou a conferência não bater, nada é gravado.
# - Confere tabela por tabela: quantidade de linhas e conteúdo.
# - A senha da origem é pedida aqui, sem aparecer na tela nem no histórico.
# - Mostra só quantidades: nenhum e-mail, nome ou valor, nem nas mensagens de erro.
#
# Opcional: ORIGEM (endereço SEM senha), ORIGEM_PSQL e DESTINO_PSQL (ex.: "docker exec -i banco psql -U postgres -d life").
set -euo pipefail
umask 077

O_PSQL=${ORIGEM_PSQL:-psql}
if [ -z "${DESTINO_PSQL:-}" ] && [ -z "${DESTINO:-}" ]; then echo "Diga o destino em DESTINO ou DESTINO_PSQL." >&2; exit 2; fi
if [ -z "${ORIGEM:-}" ]; then
  echo "Supabase > Connect > Session pooler. Cole o endereço SEM a senha (apague ':[YOUR-PASSWORD]')."
  read -rp "Endereço da origem: " ORIGEM
fi
if [[ "$ORIGEM" =~ ^[a-z]+://[^/@]*:[^/@]*@ ]]; then echo "O endereço está com a senha dentro. Tire a senha e rode de novo." >&2; exit 2; fi
if [ -z "${ORIGEM_SEM_SENHA:-}" ]; then read -rsp "Senha do banco da origem (não aparece): " SENHA; echo; else SENHA=; fi

origem() { PGPASSWORD="$SENHA" PGCONNECT_TIMEOUT=20 $O_PSQL "$ORIGEM" -X -q -v ON_ERROR_STOP=1 -v VERBOSITY=terse "$@"; }
# shellcheck disable=SC2086
destino() { if [ -n "${DESTINO_PSQL:-}" ]; then $DESTINO_PSQL -X -q -v ON_ERROR_STOP=1 -v VERBOSITY=terse "$@"; else psql "$DESTINO" -X -q -v ON_ERROR_STOP=1 -v VERBOSITY=terse "$@"; fi; }

TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT
# tabela|coluna, sem as colunas que o banco calcula sozinho
COLUNAS="select n.nspname || '.' || c.relname || '|' || a.attname
  from pg_attribute a join pg_class c on c.oid = a.attrelid join pg_namespace n on n.oid = c.relnamespace
  where c.relkind in ('r','p') and a.attnum > 0 and not a.attisdropped and a.attgenerated = ''
    and (n.nspname = 'public' or (n.nspname = 'auth' and c.relname in ('users','identities')))
  order by (n.nspname = 'auth') desc, c.relname = 'identities', c.relname, a.attnum"
echo "Lendo a estrutura dos dois bancos..."
origem -At -c "$COLUNAS" > "$TMP/o"; destino -At -c "$COLUNAS" > "$TMP/d"
grep -q '^auth.users|' "$TMP/o" || { echo "A origem não tem contas do Supabase." >&2; exit 1; }
grep -q '^auth.users|' "$TMP/d" || { echo "O destino não tem o login instalado (auth.users)." >&2; exit 1; }

nome() { printf '"%s"."%s"' "${1%%.*}" "${1#*.}"; }
FOTO="set timezone='UTC'; set datestyle='ISO, YMD'; set intervalstyle='postgres'; set bytea_output='hex'; set extra_float_digits=1; set row_security=off;"
{ echo "$FOTO"; echo "begin isolation level repeatable read read only;"; } > "$TMP/ler.sql"
: > "$TMP/vazio.sql"
TABELAS=0
while read -r t; do
  q=$(nome "$t")
  if ! grep -qF "$t|" "$TMP/d"; then
    n=$(origem -At -c "select count(*) from $q")
    [ "$n" = 0 ] && continue
    echo "A tabela $t tem $n linhas e não existe no destino. Aplique as migrações que faltam." >&2; exit 1
  fi
  falta=$(comm -23 <(grep -F "$t|" "$TMP/o" | sort) <(grep -F "$t|" "$TMP/d" | sort) | cut -d'|' -f2 | paste -sd, -)
  if [ -n "$falta" ]; then
    case $t in
      auth.*) echo "Aviso: o login do destino não tem $t ($falta); essas colunas ficam de fora." ;;
      *) echo "Faltam colunas em $t no destino: $falta. Aplique as migrações que faltam." >&2; exit 1 ;;
    esac
  fi
  cols=$(grep -F "$t|" "$TMP/o" | cut -d'|' -f2 | while read -r c; do if grep -qxF "$t|$c" "$TMP/d"; then printf '"%s"\n' "$c"; fi; done | paste -sd, -)
  # a própria origem escreve o que o destino vai executar
  cat >> "$TMP/ler.sql" <<SQL
\\echo 'COPY $q ($cols) FROM stdin;'
COPY (select $cols from $q) TO STDOUT;
\\echo '\\\\.'
select format('insert into conferir values (%L, %L, %s, %L);', '$t', 'select count(*), coalesce(md5(string_agg(h, '''' order by h)), '''') from (select md5(row($cols)::text) h from $q) x', count(*), coalesce(md5(string_agg(h, '' order by h)), '')) from (select md5(row($cols)::text) h from $q) x;
SQL
  echo "select '$t' where exists (select 1 from $q);" >> "$TMP/vazio.sql"
  TABELAS=$((TABELAS + 1))
done < <(cut -d'|' -f1 "$TMP/o" | uniq)
echo "commit;" >> "$TMP/ler.sql"

ocupadas=$({ echo "set row_security=off;"; cat "$TMP/vazio.sql"; } | destino -At | paste -sd' ' -)
if [ -n "$ocupadas" ]; then echo "O destino já tem dados em: $ocupadas" >&2; echo "Nada foi copiado." >&2; exit 1; fi

echo "Copiando $TABELAS tabelas..."
origem -At < "$TMP/ler.sql" > "$TMP/dados.sql"
{
  echo "$FOTO"; echo "begin;"
  # as regras automáticas (ex.: criar perfil ao nascer uma conta) não rodam: o perfil já vem na cópia
  echo "set local session_replication_role = replica;"
  echo "create temp table conferir (tabela text, consulta text, linhas bigint, soma text) on commit drop;"
  cat "$TMP/dados.sql"
  cat <<'SQL'
do $$
declare r record; n bigint; s text;
begin
  for r in select * from conferir loop
    execute r.consulta into n, s;
    if n <> r.linhas or s <> r.soma then raise exception 'A conferência de % não bateu (% de % linhas).', r.tabela, n, r.linhas; end if;
  end loop;
end $$;
select rpad(tabela, 40) || linhas from conferir where linhas > 0;
commit;
SQL
} > "$TMP/gravar.sql"
destino -At < "$TMP/gravar.sql"
echo "Tudo certo: quantidade e conteúdo iguais nas $TABELAS tabelas."
