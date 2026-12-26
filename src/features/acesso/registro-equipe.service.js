/** Entradas e falhas da equipe na auditoria, sem senha nem código. Quem pede não espera: a demora contaria que a conta é da equipe. */
import { env } from "../../config/env.js";
import { contar } from "../../middlewares/limite.js";
import { Auditoria, Conta } from "../../models/index.js";
import { AppError } from "../../utils/app-error.js";
import { log } from "../../utils/log.js";

const DEPOIS_MS = 50; // a resposta já saiu: nem o começo da tarefa aparece na demora dela
export async function semEsperar(fazer) {
  const rodar = () => fazer().catch((e) => log.error({ motivo: e.message }, "tarefa do acesso falhou"));
  if (env.teste) await rodar(); else setTimeout(rodar, DEPOIS_MS);
}
export async function anotarEquipe(conta, acao, ip, detalhe = {}) {
  if (conta?.tipo === "equipe") await semEsperar(() => Auditoria.create({ contaId: conta.id, acao: `acesso.${acao}`, alvo: conta.id, detalhe, ip: ip ?? "" }));
}
/** Uma linha por janela: quem insiste não enche a auditoria. */
export const anotarLimite = (email, ip) => semEsperar(async () => {
  const conta = await Conta.findOne({ where: { email, tipo: "equipe", excluidaEm: null } });
  if (!conta) return;
  try { await contar(`anotou-limite:${conta.id}`, 1, 900); } catch (e) { if (e instanceof AppError) return; throw e; }
  await Auditoria.create({ contaId: conta.id, acao: "acesso.limite", alvo: conta.id, ip: ip ?? "" });
});
