import { Auditoria, Dica, Reacao, sequelize } from "../../models/index.js";
import { naoExiste, naoPermitido } from "../../utils/app-error.js";
import { emPartes } from "../../utils/paginar.js";
import { avisar } from "../avisos/avisar.service.js";
import { verSugestao } from "../comunidade/mural.service.js";
import { pessoasDe } from "./equipe-camisetas.service.js";

const RESPOSTA = { publicada: ["Sua dica está no mural", "Outras pessoas já podem ver. O seu nome não aparece."], recusada: ["Sua dica não entrou no mural", "Ela continua guardada nas suas sugestões."] };
export async function listarDicas({ situacao, limite, cursor }) {
  const { rows, count } = await Dica.findAndCountAll({ where: { situacao }, order: [["criadoEm", "ASC"], ["id", "ASC"]], limit: limite, offset: cursor });
  const gente = await pessoasDe(rows);
  return emPartes(rows.map((d) => ({ ...verSugestao(d), assunto: d.assunto, de: { id: d.contaId, nome: gente.get(d.contaId)?.nome ?? "" } })), count, { limite, cursor });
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
  const [titulo, texto] = RESPOSTA[situacao];
  await avisar({ conta: d.contaId, tipo: "evento", titulo, texto }, transaction);
  return { ...verSugestao(d), assunto: d.assunto };
});
