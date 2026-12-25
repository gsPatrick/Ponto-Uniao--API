/** Funções, regras e termos trocados pela equipe valem em todas as cópias da API. */
import { emDia } from "../features/conteudo/conteudo-atual.service.js";
import { log } from "../utils/log.js";

export async function regrasEmDia(req, res, next) {
  // Banco fora do ar: segue com o que já tem, e quem precisar do banco responde o erro.
  try { await emDia(); } catch (e) { log.error({ motivo: e.message }, "não deu para reler as regras"); }
  next();
}
