/** A empresa aponta uma cobrança errada. Quem responde é a equipe; a fatura não muda até lá. */
import { Auditoria, Contestacao, Empresa, FaturaItem, sequelize } from "../../models/index.js";
import { conflito, naoExiste, naoPermitido } from "../../utils/app-error.js";
import { reais } from "../../utils/horas.js";
import { emPartes } from "../../utils/paginar.js";
import { agora } from "../../utils/relogio.js";
import { diaEm } from "../../utils/tempo.js";
import { conferirLimite, escolher } from "../conteudo/listas.service.js";
import { acharFatura, consulta, itensDe, visiveis } from "./faturas-lista.service.js";

const DELAS = (g) => `c.empresa_id = :empresaId AND c.tipo = 'fatura' AND c.situacao <> 'retirada' ${g.unidadeId ? "AND f.unidade_id = :unidadeId" : ""}`;
/** As retiradas somem, como na tela. */
export async function contestacoes(gestor, { limite = 100, cursor = 0, bill = null, id = null } = {}) {
  const linhas = await consulta(`SELECT c.*, count(*) OVER () AS total FROM contestacoes c JOIN faturas f ON f.id = c.fatura_id WHERE ${DELAS(gestor)} ${bill ? "AND c.fatura_id = :bill" : ""} ${id ? "AND c.id = :id" : ""}
    ORDER BY c.criado_em DESC, c.id LIMIT :limite OFFSET :cursor`, { ...visiveis(gestor), bill, id, limite, cursor });
  const itens = await itensDe([...new Set(linhas.map((l) => l.fatura_id))]);
  return emPartes(linhas.map((l) => ({
    id: l.id, bill: l.fatura_id, item: itens.get(l.fatura_id).find((i) => i.id === l.fatura_item_id), motivo: l.motivo, texto: l.texto, data: diaEm(new Date(l.criado_em)),
    situacao: l.situacao, resposta: l.resposta, credito: l.credito_centavos === null ? null : reais(l.credito_centavos),
  })), linhas[0]?.total ?? 0, { limite, cursor });
}
export async function contestar(gestor, contaId, { bill, item, motivo: pedido, texto }) {
  const id = await sequelize.transaction(async (transaction) => {
    const { nome: motivo } = await escolher("motivos", "fatura", pedido, { campo: "motivo", erro: "Escolha o motivo." }, transaction);
    await conferirLimite("contestacaoDaFatura", texto, "texto", transaction);
    await Empresa.findByPk(gestor.empresaId, { lock: transaction.LOCK.NO_KEY_UPDATE, transaction });
    const f = await acharFatura(gestor, bill, { transaction });
    const alvo = (await itensDe([f.id], transaction)).get(f.id).find((i) => i.id === item);
    if (!alvo || !(await FaturaItem.count({ where: { id: item, faturaId: f.id }, transaction }))) throw naoExiste("Não encontramos esta missão na fatura.");
    if (!alvo.people) throw naoPermitido("credito", "Um crédito não pode ser contestado. Fale com o suporte.");
    if ((await consulta("SELECT 1 FROM contestacoes WHERE fatura_item_id = :item AND situacao <> 'retirada'", { item }, transaction)).length) throw conflito("ja-contestada", "Esta missão já foi contestada.");
    const c = await Contestacao.create({ tipo: "fatura", contaId, empresaId: gestor.empresaId, faturaId: f.id, faturaItemId: item, motivo, texto, situacao: "analise", resposta: "" }, { transaction });
    await Auditoria.create({ contaId, acao: "fatura.contestar", alvo: c.id, detalhe: { motivo }, em: agora() }, { transaction });
    return c.id;
  });
  return (await contestacoes(gestor, { id })).itens[0];
}
export async function retirar(gestor, id) {
  const [c] = await consulta(`SELECT c.id FROM contestacoes c JOIN faturas f ON f.id = c.fatura_id WHERE ${DELAS(gestor)} AND c.id = :id`, { ...visiveis(gestor), id });
  if (!c) throw naoExiste("Não encontramos esta contestação.");
  const [n] = await Contestacao.update({ situacao: "retirada" }, { where: { id, situacao: "analise" } });
  if (!n) throw naoPermitido("ja-respondida", "A equipe já respondeu esta contestação.");
}
