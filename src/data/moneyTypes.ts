import type { Invoice } from '../raiz/financeiro/domain/types'
export * from '../raiz/financeiro/domain/types'
export const byDueDate = (a: Invoice, b: Invoice) => a.dueDate.localeCompare(b.dueDate) || a.cardName.localeCompare(b.cardName, 'pt-BR')
