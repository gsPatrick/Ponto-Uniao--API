import { AppError, naoExiste } from "../utils/app-error.js";
import { log } from "../utils/log.js";

export const semRota = (req, res, next) => next(naoExiste("Este endereço não existe na API."));

const DO_EXPRESS = {
  "entity.too.large": [413, "grande-demais", "O arquivo é grande demais."],
  "entity.parse.failed": [400, "json", "Não entendemos os dados enviados."],
};
// eslint-disable-next-line no-unused-vars
export function erro(e, req, res, next) {
  if (res.headersSent) return res.destroy();
  const conhecido = DO_EXPRESS[e.type];
  const err = e instanceof AppError ? e : conhecido ? new AppError(...conhecido) : null;
  if (!err) {
    log.error({ err: { name: e.name, message: e.message, stack: e.stack }, metodo: req.method, rota: req.route?.path || req.path }, "erro não previsto");
    return res.status(500).json({ error: "interno", message: "Algo deu errado do nosso lado. Tente de novo em instantes." });
  }
  const { espera, ...extra } = err.extra;
  if (espera) res.set("Retry-After", String(espera));
  res.status(err.statusCode).json({ error: err.code, message: err.message, ...extra });
}
