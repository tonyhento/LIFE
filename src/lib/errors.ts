/** Erro com mensagem pronta para a tela (usado por todos os módulos). */
export class AppError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'AppError'
  }
}
