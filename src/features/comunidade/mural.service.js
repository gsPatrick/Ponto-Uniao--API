/** O que esta pessoa marcou e sugeriu: `settings.mural` do front. */
import { Dica, Reacao } from "../../models/index.js";
import { diaEm } from "../../utils/tempo.js";

export const verSugestao = (d) => ({ id: d.id, texto: d.texto, data: diaEm(d.criadoEm), situacao: d.situacao, ...(d.motivo && { motivo: d.motivo }) });
export async function muralDe(contaId) {
  const [reacoes, dicas] = await Promise.all([Reacao.findAll({ where: { contaId } }), Dica.findAll({ where: { contaId }, order: [["criadoEm", "DESC"], ["id", "ASC"]] })]);
  return { reacoes: Object.fromEntries(reacoes.map((r) => [r.dica, r.reacao])), dicas: dicas.map(verSugestao) };
}
