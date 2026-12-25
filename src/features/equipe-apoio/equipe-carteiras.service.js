/** Carteiras de trabalho na fila da equipe. Trocada depois de aceita, vem com a anterior, para comparar as duas. */
import { Op } from "sequelize";
import { Arquivo, Carteira } from "../../models/index.js";
import { diaEm } from "../../utils/tempo.js";
import { ver as verArquivo } from "../arquivos/arquivos.service.js";
import { decidirCarteira, listarCarteiras } from "../cursos/carteira-decidir.service.js";

export { decidirCarteira };
/** `anterior`: a última aceita antes desta. `null` no primeiro envio. */
export async function listar(filtro) {
  const lista = await listarCarteiras(filtro);
  const antigas = await Carteira.findAll({ where: { contaId: { [Op.in]: lista.itens.map((c) => c.conta) }, situacao: "aceita" }, include: { model: Arquivo, as: "arquivo" }, order: [["enviadaEm", "DESC"]] });
  const antes = (c) => antigas.find((a) => a.contaId === c.conta && a.enviadaEm < c.enviadaEm);
  return { ...lista, itens: lista.itens.map((c) => { const a = antes(c); return { ...c, anterior: a ? { aceitas: a.aceitas, aceitaEm: diaEm(a.decididaEm), arquivo: a.arquivo ? verArquivo(a.arquivo) : null } : null }; }) };
}
