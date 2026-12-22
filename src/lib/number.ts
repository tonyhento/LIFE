/** "5.000", "2,5" e "2.5" -> número; vazio ou inválido -> null. */
export const readNumber = (t: string) => { const n = Number(t.trim().replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.')); return t.trim() && Number.isFinite(n) ? n : null }
