/** Erro que a pessoa pode ler. `message` aparece na tela como está. */
export class AppError extends Error {
  constructor(statusCode, code, message, extra = {}) {
    super(message);
    Object.assign(this, { statusCode, code, extra });
  }
}
const tipo = (status) => (code, message, extra) => new AppError(status, code, message, extra);
export const invalido = tipo(400);
export const semSessao = () => new AppError(401, "sem-sessao", "Entre na sua conta para continuar.");
export const proibido = (message = "Você não tem permissão para isso.", code = "sem-permissao") => new AppError(403, code, message);
export const naoExiste = (message = "Não encontramos o que você procura.") => new AppError(404, "nao-existe", message);
export const conflito = tipo(409);
export const venceu = tipo(410);
export const naoPermitido = tipo(422);
export const foraDoAr = (message = "A consulta está fora do ar. Tente de novo em instantes.") => new AppError(502, "fora-do-ar", message);
