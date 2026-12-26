/** Carteiras de trabalho na fila da equipe. Trocada depois de aceita, vem com a anterior, para comparar as duas. */
import { Op } from "sequelize";
import { Alerta, Arquivo, Carteira } from "../../models/index.js";
import { diaEm } from "../../utils/tempo.js";
import { ver as verArquivo } from "../arquivos/arquivos.service.js";
import { fotosParaEquipe } from "../fotos/foto-endereco.service.js";
import { decidirCarteira, listarCarteiras } from "../cursos/carteira-decidir.service.js";

export { decidirCarteira };
/** `anterior`: a última aceita antes desta. `null` no primeiro envio. `suspeita`: há alerta que ainda segura esta carteira. */
export async function listar(filtro) {
  const lista = await listarCarteiras(filtro);
  const antigas = await Carteira.findAll({ where: { contaId: { [Op.in]: lista.itens.map((c) => c.conta) }, situacao: "aceita" }, include: { model: Arquivo, as: "arquivo" }, order: [["enviadaEm", "DESC"]] });
  const [fotos, suspeitas] = await Promise.all([fotosParaEquipe(lista.itens.map((c) => c.conta)), Alerta.findAll({ where: { origem: "carteira", alvo: lista.itens.map((c) => c.id), situacao: { [Op.ne]: "limpo" } }, attributes: ["alvo"] })]), sob = new Set(suspeitas.map((a) => a.alvo));
  const antes = (c) => antigas.find((a) => a.contaId === c.conta && a.enviadaEm < c.enviadaEm);
  return { ...lista, itens: lista.itens.map((c) => { const a = antes(c); return { ...c, foto: fotos.get(c.conta) ?? "", suspeita: sob.has(c.id), anterior: a ? { aceitas: a.aceitas, aceitaEm: diaEm(a.decididaEm), arquivo: a.arquivo ? verArquivo(a.arquivo) : null } : null }; }) };
}
