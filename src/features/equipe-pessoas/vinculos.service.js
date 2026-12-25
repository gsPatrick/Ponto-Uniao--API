/** O vínculo de cada gestor com a empresa: a lista de quem a equipe ainda precisa identificar, e a troca. */
import { QueryTypes } from "sequelize";
import { Auditoria, Empresa, Gestor, sequelize } from "../../models/index.js";
import { conflito, naoExiste, naoPermitido } from "../../utils/app-error.js";
import { emPartes } from "../../utils/paginar.js";
import { agora } from "../../utils/relogio.js";
import { travarUnidades } from "../alertas/alertas.service.js";
import { avisar } from "../avisos/avisar.service.js";
import { estadoDaProcuracao, faltaProcuracao } from "../documentos/procuracao.service.js";

/** Contas de antes da migração 097 em que não deu para saber quem abriu. Ninguém aqui está travado. */
export const SEM_VINCULO = "FROM gestores g JOIN empresas e ON e.id = g.empresa_id WHERE g.vinculo = '' AND g.removido_em IS NULL AND e.situacao <> 'encerrada'";
/** `procurador`: o cadastro da empresa dizia que quem abriu a conta tinha procuração. */
export async function listarVinculos({ limite, cursor }) {
  const ler = (sql) => sequelize.query(sql, { replacements: { limite, cursor }, type: QueryTypes.SELECT });
  const [linhas, [{ total }]] = await Promise.all([
    ler(`SELECT g.id, g.conta_id, g.empresa_id, g.nome, g.email, g.papel, g.aceito_em, e.nome AS empresa, e.procuracao ${SEM_VINCULO} ORDER BY g.criado_em, g.id LIMIT :limite OFFSET :cursor`), ler(`SELECT count(*)::int AS total ${SEM_VINCULO}`),
  ]);
  const itens = await Promise.all(linhas.map(async (l) => ({
    id: l.id, conta: l.conta_id, nome: l.nome, email: l.email, papel: l.papel, vinculo: "", desde: l.aceito_em, empresa: { id: l.empresa_id, nome: l.empresa }, procurador: l.procuracao, procuracao: await estadoDaProcuracao({ empresaId: l.empresa_id }),
  })));
  return emPartes(itens, total, { limite, cursor });
}
/** Quem vira procurador sem procuração aprovada para de publicar na hora, e recebe o que fazer. */
export const mudarVinculo = (equipe, id, { vinculo, motivo }, ip) => sequelize.transaction(async (transaction) => {
  const { empresaId } = await Gestor.findByPk(id, { attributes: ["empresaId"], transaction }) ?? {};
  if (!empresaId) throw naoExiste("Não encontramos este gestor.");
  await Empresa.findByPk(empresaId, { attributes: ["id"], lock: transaction.LOCK.NO_KEY_UPDATE, transaction });
  await travarUnidades(empresaId, transaction);
  const g = await Gestor.findByPk(id, { lock: true, transaction }), de = g.vinculo;
  if (g.removidoEm || !g.contaId) throw naoPermitido("sem-acesso", "Esta pessoa não tem acesso à empresa.");
  if (de === vinculo) throw conflito("ja-esta", "Este já é o vínculo desta pessoa.");
  await g.update({ vinculo }, { transaction });
  await Auditoria.create({ contaId: equipe.id, acao: "empresa.vinculo", alvo: empresaId, detalhe: { gestor: id, de, para: vinculo, motivo }, ip, em: agora() }, { transaction });
  const falta = await faltaProcuracao(g, transaction);
  if (falta) await avisar({ conta: g.contaId, tipo: "evento", titulo: "Precisamos da procuração", texto: falta.texto }, transaction);
  return { id, vinculo, empresa: empresaId, publica: !falta, procuracao: await estadoDaProcuracao(g, transaction) };
});
