export function authError(message: string): string {
  const m = message.toLowerCase()
  if (m.includes('invalid login credentials')) return 'E-mail ou senha incorretos.'
  if (m.includes('email not confirmed')) return 'Confirme o e-mail antes de entrar.'
  if (m.includes('signups not allowed') || m.includes('signup is disabled')) return 'O cadastro ainda não está aberto.'
  if (m.includes('not authorized') || m.includes('sending confirmation')) return 'Não conseguimos enviar o e-mail de confirmação. Tente mais tarde.'
  if (m.includes('rate limit') || m.includes('too many')) return 'Muitas tentativas. Aguarde um pouco e tente de novo.'
  if (m.includes('fetch') || m.includes('network')) return 'Sem conexão com o servidor. Verifique a internet.'
  if (m.includes('should be different')) return 'A nova senha precisa ser diferente da atual.'
  if (m.includes('weak') || m.includes('at least')) return 'Senha fraca. Use 8 caracteres ou mais, com minúscula, maiúscula e número.'
  if (m.includes('session') || m.includes('expired')) return 'O link expirou ou já foi usado. Peça um novo.'
  return 'Não foi possível concluir. Tente de novo.'
}
/** Mesma regra do Raiz. */
export function passwordProblem(p: string): string | null {
  if (p.length < 8) return 'Use pelo menos 8 caracteres.'
  return /[a-z]/.test(p) && /[A-Z]/.test(p) && /\d/.test(p) ? null : 'Use letras minúsculas, maiúsculas e números.'
}
