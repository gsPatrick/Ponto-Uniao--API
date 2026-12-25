/** A equipe responde contestação de ganho e de fatura. As de nota são de outra área. */
import { Auditoria, Autonomo, Contestacao, Empresa, FaturaItem, Ganho, Missao, sequelize } from "../../models/index.js";
import { funcao } from "../../config/funcoes.js";
import { conflito, naoExiste, naoPermitido } from "../../utils/app-error.js";
import { paraCentavos, reais } from "../../utils/horas.js";
import { emPartes } from "../../utils/paginar.js";
import { agora } from "../../utils/relogio.js";
import { diaEm } from "../../utils/tempo.js";
import { proximoRepasse } from "../../utils/calendario.js";
import { avisar } from "../avisos/avisar.service.js";
import { creditar } from "../faturas/creditos.service.js";
import { itensDe } from "../faturas/faturas-lista.service.js";
import { consulta } from "../ganhos/ganhos-lista.service.js";
import { abrirPix, enviar, travarCarteira } from "../pagamentos/pix.service.js";

export async function listar({ tipo, situacao, limite, cursor }) {
  const linhas = await consulta(`SELECT c.*, m.funcao, m.dia, e.nome AS loja, a.nome AS pessoa, coalesce(g.centavos, i.centavos) AS centavos, count(*) OVER () AS total FROM contestacoes c
      LEFT JOIN ganhos g ON g.id = c.ganho_id LEFT JOIN fatura_itens i ON i.id = c.fatura_item_id JOIN missoes m ON m.id = coalesce(g.missao_id, i.missao_id) JOIN empresas e ON e.id = m.empresa_id LEFT JOIN autonomos a ON a.conta_id = c.conta_id
    WHERE c.tipo = :tipo AND c.situacao = :situacao ORDER BY c.criado_em, c.id LIMIT :limite OFFSET :cursor`, { tipo, situacao, limite, cursor });
  const faturas = await itensDe([...new Set(linhas.map((l) => l.fatura_id).filter(Boolean))]);
  const valor = (l) => (l.fatura_id ? faturas.get(l.fatura_id).find((i) => i.id === l.fatura_item_id)?.pay : undefined) ?? reais(l.centavos);
  return emPartes(linhas.map((l) => ({
    id: l.id, tipo: l.tipo, de: l.tipo === "ganho" ? l.pessoa : l.loja, loja: l.loja, role: l.funcao, date: l.dia, valor: valor(l), motivo: l.motivo, texto: l.texto,
    situacao: l.situacao, resposta: l.resposta, credito: l.credito_centavos === null ? null : reais(l.credito_centavos), desde: l.criado_em,
  })), linhas[0]?.total ?? 0, { limite, cursor });
}
/** O ganho já foi pago, então a diferença sai em um Pix próprio, na hora. */
async function creditarPessoa(c, transaction) {
  const autonomo = await Autonomo.findByPk(c.contaId, { transaction });
  if (!autonomo.pixCifrado) throw naoPermitido("sem-chave", "A pessoa está sem chave Pix.");
  const hoje = diaEm(agora());
  const { modo } = await Ganho.findByPk(c.ganhoId, { attributes: ["modo"], transaction });
  return abrirPix({ autonomo, modo, bruto: c.creditoCentavos, tipo: "antecipado", dia: hoje, semana: proximoRepasse(hoje), idExterno: `cred-${c.id}-1` }, transaction);
}
async function creditarEmpresa(c, transaction) {
  const empresa = await Empresa.findByPk(c.empresaId, { transaction });
  const item = await FaturaItem.findByPk(c.faturaItemId, { include: { model: Missao, as: "missao" }, transaction });
  const cobrado = (await itensDe([c.faturaId], transaction)).get(c.faturaId).find((i) => i.id === c.faturaItemId);
  if (c.creditoCentavos > paraCentavos(cobrado.pay)) throw naoPermitido("credito-alto", "O crédito é maior que o valor cobrado.", { campo: "credito" });
  await creditar(empresa, c, { missao: item.missaoId, unidade: item.missao.unidadeId, detalhe: funcao(item.missao.funcao).nome }, transaction);
}
export async function decidir(equipe, id, { decisao, resposta, credito }, ip) {
  const alvo = await Contestacao.findOne({ where: { id, tipo: ["ganho", "fatura"] } });
  if (!alvo) throw naoExiste("Não encontramos esta contestação.");
  const ganho = alvo.tipo === "ganho";
  const pix = await sequelize.transaction(async (transaction) => {
    if (ganho) await travarCarteira(alvo.contaId, transaction); else await Empresa.findByPk(alvo.empresaId, { lock: transaction.LOCK.NO_KEY_UPDATE, transaction });
    const c = await Contestacao.findByPk(id, { lock: true, transaction });
    if (c.situacao !== "analise") throw conflito("ja-respondida", "Esta contestação já foi respondida ou retirada.");
    const aceita = decisao === "aceitar";
    await c.update({ situacao: aceita ? "aceita" : "negada", resposta, creditoCentavos: aceita ? paraCentavos(credito) : null, respondidaEm: agora(), respondidaPor: equipe.id }, { transaction });
    await Auditoria.create({ contaId: equipe.id, acao: `contestacao.${decisao}`, alvo: id, detalhe: { tipo: c.tipo, credito: c.creditoCentavos, resposta }, ip, em: agora() }, { transaction });
    await avisar({ ...(ganho ? { conta: c.contaId } : { empresa: c.empresaId, permissao: "dinheiro" }), modelo: aceita ? "contestacao-aceita" : "contestacao-negada", chave: `contestacao:${id}` }, transaction);
    if (!aceita) return null;
    return ganho ? creditarPessoa(c, transaction) : creditarEmpresa(c, transaction);
  });
  if (pix) await enviar(pix);
  return { id, situacao: decisao === "aceitar" ? "aceita" : "negada" };
}
