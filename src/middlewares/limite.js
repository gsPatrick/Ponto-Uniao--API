import { sequelize } from "../config/database.js";
import { AppError } from "../utils/app-error.js";
import { agora, daqui } from "../utils/relogio.js";
import { catchAsync } from "../utils/catch-async.js";

/** Conta no banco: vale também com várias cópias da API no ar. */
export async function contar(chave, quantos, segundos, message = "Muitas tentativas. Espere um pouco e tente de novo.") {
  const [[l]] = await sequelize.query(`INSERT INTO limites (chave, quantos, ate) VALUES (:chave, 1, :ate)
    ON CONFLICT (chave) DO UPDATE SET
      quantos = CASE WHEN limites.ate <= :agora THEN 1 ELSE limites.quantos + 1 END,
      ate = CASE WHEN limites.ate <= :agora THEN EXCLUDED.ate ELSE limites.ate END
    RETURNING quantos, ate`, { replacements: { chave, ate: daqui({ segundos }), agora: agora() } });
  if (l.quantos > quantos) throw new AppError(429, "muitas-tentativas", message, { espera: Math.max(1, Math.ceil((new Date(l.ate) - agora()) / 1000)) });
}
/** Uma a menos, e nunca zera: quem errou antes continua com os erros contados. */
export const devolverTentativa = (chave) => sequelize.query("UPDATE limites SET quantos = quantos - 1 WHERE chave = :chave AND quantos > 0 AND ate > :agora", { replacements: { chave, agora: agora() } });
export const limite = (nome, quantos, segundos, message) => catchAsync(async (req, res, next) => {
  await contar(`${nome}:${req.ip}`, quantos, segundos, message);
  next();
});
