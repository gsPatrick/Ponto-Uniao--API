import { QueryTypes } from "sequelize";
import { Auditoria, Dica, Reacao, sequelize } from "../../models/index.js";
import { naoExiste, naoPermitido } from "../../utils/app-error.js";
import { contem, palavras, semAcentoSql } from "../../utils/busca.js";
import { emPartes } from "../../utils/paginar.js";
import { avisar } from "../avisos/avisar.service.js";
import { verSugestao } from "../comunidade/mural.service.js";
import { fotosParaEquipe } from "../fotos/foto-endereco.service.js";
import { pessoasDe } from "./equipe-camisetas.service.js";

const NO_ESTADO = `FROM dicas d LEFT JOIN autonomos n ON n.conta_id = d.conta_id WHERE true`;
/** Para ler: a mais antiga primeiro. Decididas: a última decisão primeiro. `rosto`: a foto de quem mandou. `decididaEm`: nula enquanto espera. `quantas` conta as três situações, com a mesma busca. */
export async function listarDicas({ situacao, busca, limite, cursor }) {
  const valores = { situacao, limite, cursor };
  const de = `${NO_ESTADO} ${palavras(busca).map((p, i) => { valores[`p${i}`] = contem(p); return `AND ${semAcentoSql("coalesce(n.nome, '') || ' ' || d.texto")} LIKE :p${i}`; }).join(" ")}`;
  const consultar = (sql) => sequelize.query(sql, { replacements: valores, type: QueryTypes.SELECT });
  const [ids, [quantas]] = await Promise.all([
    consultar(`SELECT d.id ${de} AND d.situacao = :situacao ORDER BY ${situacao === "analise" ? "d.criado_em" : "d.atualizado_em DESC"}, d.id LIMIT :limite OFFSET :cursor`),
    consultar(`SELECT ${["analise", "publicada", "recusada"].map((x) => `count(*) FILTER (WHERE d.situacao = '${x}')::int AS ${x}`).join(", ")} ${de}`),
  ]);
  const por = new Map((await Dica.findAll({ where: { id: ids.map((l) => l.id) } })).map((d) => [d.id, d])), linhas = ids.map((l) => por.get(l.id)).filter(Boolean), contas = linhas.map((d) => d.contaId);
  const [gente, rostos] = await Promise.all([pessoasDe(linhas), fotosParaEquipe(contas)]);
  return { ...emPartes(linhas.map((d) => ({ ...verSugestao(d), assunto: d.assunto, em: d.criadoEm, decididaEm: d.situacao === "analise" ? null : d.atualizadoEm, rosto: rostos.get(d.contaId) ?? "", de: { id: d.contaId, nome: gente.get(d.contaId)?.nome ?? "" } })), quantas[situacao], { limite, cursor }), quantas };
}
/** A publicada também pode sair do mural: basta recusar depois. */
export const decidirDica = (equipe, id, { decisao, assunto, motivo = "" }, ip) => sequelize.transaction(async (transaction) => {
  const d = await Dica.findByPk(id, { lock: true, transaction });
  if (!d) throw naoExiste("Não encontramos esta dica.");
  const situacao = decisao === "publicar" ? "publicada" : "recusada";
  if (d.situacao === situacao) throw naoPermitido("ja-decidido", "Esta dica já está assim.");
  await d.update({ situacao, motivo, ...(assunto && { assunto }) }, { transaction });
  if (situacao === "recusada") await Reacao.destroy({ where: { dica: id }, transaction });
  await Auditoria.create({ contaId: equipe.id, acao: `dica.${decisao}`, alvo: id, detalhe: { assunto: assunto ?? "", ...(motivo && { motivo }) }, ip }, { transaction });
  await avisar({ conta: d.contaId, modelo: `dica-${situacao}` }, transaction);
  return { ...verSugestao(d), assunto: d.assunto };
});
