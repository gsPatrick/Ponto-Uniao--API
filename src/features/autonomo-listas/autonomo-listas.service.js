/** O que a pessoa marcou: vagas salvas, "avise-me" e lojas que ela não quer ver. */
import { QueryTypes } from "sequelize";
import { Empresa, ListaPessoa, Missao, Relacao, sequelize } from "../../models/index.js";
import { naoExiste } from "../../utils/app-error.js";
import { agora } from "../../utils/relogio.js";
import { bloqueado } from "../missoes/reserva.service.js";

const consultar = (sql, bind, transaction) => sequelize.query(sql, { bind, type: QueryTypes.SELECT, transaction });

/** Os campos `salvas`, `aviseMe` e `lojasBloqueadas` de `settings`. `lojasEscondidas` traz o id, para voltar a ver. */
export async function listasDe(contaId, transaction) {
  const [marcas, lojas] = await Promise.all([
    consultar(`SELECT l.missao_id AS id, l.tipo FROM listas_pessoa l JOIN missoes m ON m.id = l.missao_id
      WHERE l.conta_id = $contaId AND m.inicio_em > $agora AND m.cancelada_em IS NULL ORDER BY l.criado_em, l.missao_id`, { contaId, agora: agora() }, transaction),
    consultar("SELECT e.id, e.nome FROM relacoes r JOIN empresas e ON e.id = r.empresa_id WHERE r.conta_id = $contaId AND r.tipo = 'escondida' ORDER BY e.nome, e.id", { contaId }, transaction),
  ]);
  const ids = (tipo) => marcas.filter((x) => x.tipo === tipo).map((x) => x.id);
  return { salvas: ids("salva"), aviseMe: ids("avise"), lojasBloqueadas: lojas.map((l) => l.nome), lojasEscondidas: lojas };
}
export async function marcar(contaId, missaoId, tipo) {
  const m = await Missao.findByPk(missaoId, { attributes: ["id", "empresaId"] });
  if (!m || await bloqueado(contaId, m.empresaId)) throw naoExiste("Não encontramos esta missão.");
  await ListaPessoa.bulkCreate([{ contaId, missaoId, tipo, criadoEm: agora() }], { ignoreDuplicates: true });
  return listasDe(contaId);
}
export async function desmarcar(contaId, missaoId, tipo) {
  await ListaPessoa.destroy({ where: { contaId, missaoId, tipo } });
  return listasDe(contaId);
}
/** A loja não fica sabendo. Reservas feitas continuam; os pedidos de aviso dela deixam de valer. */
export async function esconderLoja(contaId, empresaId) {
  if (!(await Empresa.count({ where: { id: empresaId } }))) throw naoExiste("Não encontramos esta loja.");
  await sequelize.transaction(async (transaction) => {
    await Relacao.bulkCreate([{ contaId, empresaId, tipo: "escondida", criadoEm: agora() }], { ignoreDuplicates: true, transaction });
    await sequelize.query("DELETE FROM listas_pessoa l USING missoes m WHERE m.id = l.missao_id AND l.conta_id = $contaId AND l.tipo = 'avise' AND m.empresa_id = $empresaId", { bind: { contaId, empresaId }, transaction });
  });
  return listasDe(contaId);
}
export async function mostrarLoja(contaId, empresaId) {
  await Relacao.destroy({ where: { contaId, empresaId, tipo: "escondida" } });
  return listasDe(contaId);
}
