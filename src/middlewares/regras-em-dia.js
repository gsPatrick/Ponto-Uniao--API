/** Funções, regras e termos trocados pela equipe valem em todas as cópias da API. */
import { atualizar, emDia } from "../features/conteudo/conteudo-atual.service.js";
import { log } from "../utils/log.js";

export async function regrasEmDia(req, res, next) {
  // Banco fora do ar: segue com o que já tem, e quem precisar do banco responde o erro.
  // Quem grava lê o banco agora: a regra que acabou de sair já vale para os limites do formulário.
  try { await (["GET", "HEAD", "OPTIONS"].includes(req.method) ? emDia() : atualizar()); } catch (e) { log.error({ motivo: e.message }, "não deu para reler as regras"); }
  next();
}
