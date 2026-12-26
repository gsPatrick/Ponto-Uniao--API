/** A equipe olha a conta do Ponto União e diz se o Pix da recarga chegou. Só aqui, ou no aviso de um banco, o saldo sobe. */
import { Arquivo, Auditoria, Cobranca, Empresa, sequelize } from "../../models/index.js";
import { conflito, naoExiste } from "../../utils/app-error.js";
import { contem, palavras, semAcentoSql } from "../../utils/busca.js";
import { paraCentavos, reais } from "../../utils/horas.js";
import { emPartes } from "../../utils/paginar.js";
import { agora } from "../../utils/relogio.js";
import { provedorDe } from "../../providers/pagamentos/index.js";
import { abrir } from "../arquivos/arquivos.service.js";
import { avisarRecargaRecusada } from "../avisos/avisos-prontos.service.js";
import { consulta } from "../faturas/faturas-lista.service.js";
import { porSaldo } from "../pagamentos/cobranca-aplicar.service.js";
import { faseDe, FASE_SQL, papelDaRecarga } from "./recarga-fase.js";

const SO_RECARGA = { faturaId: null };
/** Trava na mesma ordem do aviso do banco: empresa, depois cobrança. Assim os dois nunca se cruzam. */
const naRecarga = async (id, fn) => {
  const alvo = await Cobranca.findOne({ where: { id, ...SO_RECARGA }, attributes: ["empresaId"] });
  if (!alvo) throw naoExiste("Não encontramos esta recarga.");
  return sequelize.transaction(async (transaction) => {
    const empresa = await Empresa.findByPk(alvo.empresaId, { lock: transaction.LOCK.NO_KEY_UPDATE, transaction });
    return fn(await Cobranca.findByPk(id, { lock: true, transaction }), empresa, transaction);
  });
};
const tela = (c) => ({ id: c.id, fase: faseDe(c), valor: reais(c.centavos), recebido: c.recebidoCentavos ? reais(c.recebidoCentavos) : null, motivo: c.motivo, conferidaEm: c.conferidaEm });

/**
 * `recebido` em reais, quando chegou outro valor: entra no saldo o que chegou [EX]. Repetir não soma de novo.
 * Vale também para a recusada, a vencida e a cancelada: se o dinheiro apareceu na conta, ele é da empresa.
 * No automático, a equipe não vê a conta: quem diz quanto chegou é o gateway, e sem ele nada entra.
 */
export async function confirmarRecarga(equipe, id, dados, ip) {
  const c = await Cobranca.findOne({ where: { id, ...SO_RECARGA } });
  if (c?.modo !== "automatico" || c.situacao === "paga") return confirmar(equipe, id, dados, ip);
  const r = await provedorDe(c).consultarCobranca(c.idExterno);
  if (r.situacao !== "paga") throw conflito("nao-chegou", "O gateway ainda não recebeu este Pix.");
  return confirmar(equipe, id, { ...dados, recebido: reais(r.centavos) }, ip);
}
const confirmar = (equipe, id, { recebido, nota = "" } = {}, ip) => naRecarga(id, async (c, empresa, transaction) => {
  const centavos = recebido === undefined || recebido === null ? c.centavos : paraCentavos(recebido);
  if (c.situacao === "paga") {
    if (centavos !== (c.recebidoCentavos ?? c.centavos)) throw conflito("ja-conferida", "Esta recarga já foi confirmada com outro valor.");
    return tela(c);
  }
  await c.update({ situacao: "paga", pagaEm: agora(), recebidoCentavos: centavos, motivo: "", conferidaEm: agora(), conferidaPor: equipe.id }, { transaction });
  await Auditoria.create({ contaId: equipe.id, acao: "recarga.confirmar", alvo: id, detalhe: { pedido: c.centavos, recebido: centavos, nota }, ip, em: agora() }, { transaction });
  await porSaldo(c, empresa, transaction);
  return tela(c);
});
export const recusarRecarga = (equipe, id, { motivo }, ip) => naRecarga(id, async (c, _empresa, transaction) => {
  if (c.situacao === "paga") throw conflito("ja-conferida", "Esta recarga já foi confirmada.");
  if (c.situacao === "cancelada") throw conflito("recarga-cancelada", "A empresa cancelou esta recarga.");
  if (c.situacao === "recusada") return tela(c);
  await c.update({ situacao: "recusada", motivo, conferidaEm: agora(), conferidaPor: equipe.id }, { transaction });
  await Auditoria.create({ contaId: equipe.id, acao: "recarga.recusar", alvo: id, detalhe: { motivo }, ip, em: agora() }, { transaction });
  await avisarRecargaRecusada(c, motivo, transaction);
  return tela(c);
});

/** Nome, razão social ou CNPJ, com ou sem pontos. No CNPJ, só a partir de 3 números: "Loja 2" não traz toda empresa com 2 no CNPJ. Olha as empresas uma vez, e não uma vez por recarga. */
export function porEmpresa(busca, coluna = "c.empresa_id") {
  const valores = {}, cnpjDe = (v) => v.replace(/[\s./-]/g, "").toUpperCase(), todas = palavras(busca), inteira = cnpjDe(busca);
  const noCnpj = (v, chave) => { if (!/\d.*\d.*\d/.test(v)) return ""; valores[chave] = contem(v); return ` OR e.cnpj LIKE :${chave}`; };
  const cada = todas.map((p, i) => { valores[`p${i}`] = contem(p); return `(${semAcentoSql("e.nome")} LIKE :p${i} OR ${semAcentoSql("e.razao")} LIKE :p${i}${noCnpj(cnpjDe(p), `c${i}`)})`; });
  return { valores, onde: cada.length ? `AND ${coluna} = ANY(ARRAY(SELECT e.id FROM empresas e WHERE (${cada.join(" AND ")}${/^\d+$/.test(inteira) ? noCnpj(inteira, "inteiro") : ""})))` : "" };
}
/** Para a fila da equipe. Sem `fase`, tudo. Quem espera há mais tempo vem primeiro; as já resolvidas, da mais nova para a mais velha. */
export async function listarRecargas({ fase, busca = "", limite = 50, cursor = 0 } = {}) {
  const f = porEmpresa(busca), valores = { ...f.valores, fase, agora: agora() };
  const ordem = fase === "conferencia" ? "informada_em, id" : "coalesce(conferida_em, criado_em) DESC, id";
  const de = `FROM (SELECT c.*, ${FASE_SQL} AS fase, e.nome AS empresa, e.cnpj, u.nome AS unidade FROM cobrancas c JOIN empresas e ON e.id = c.empresa_id JOIN unidades u ON u.id = c.unidade_id
    WHERE c.fatura_id IS NULL ${f.onde}) x ${fase ? "WHERE fase = :fase" : ""}`;
  const [linhas, [{ total }]] = await Promise.all([
    consulta(`SELECT y.*, (SELECT mime FROM arquivos WHERE papel = 'recarga:' || y.id AND situacao = 'pronto' ORDER BY atualizado_em DESC LIMIT 1) AS mime
      FROM (SELECT * ${de} ORDER BY ${ordem} LIMIT :limite OFFSET :cursor) y
      ORDER BY ${ordem}`, { ...valores, limite, cursor }),
    consulta(`SELECT count(*)::int AS total ${de}`, valores),
  ]);
  return emPartes(linhas.map((l) => ({
    id: l.id, fase: l.fase, empresa: { id: l.empresa_id, nome: l.empresa, cnpj: l.cnpj }, unidade: { id: l.unidade_id, nome: l.unidade }, valor: reais(l.centavos), recebido: l.recebido_centavos ? reais(l.recebido_centavos) : null,
    motivo: l.motivo, por: l.pedida_por_nome, criadaEm: l.criado_em, venceEm: l.vence_em, informadaEm: l.informada_em, informadaPor: l.informada_por, conferidaEm: l.conferida_em, comprovante: l.mime ? { tipo: l.mime } : null,
  })), total, { limite, cursor });
}
/** { mime, conteudo }. `conta`: quem da equipe abriu, para ficar registrado. */
export async function abrirComprovante(conta, id, ip) {
  const a = await Arquivo.findOne({ where: { papel: papelDaRecarga(id), situacao: "pronto" }, order: [["atualizadoEm", "DESC"]] });
  if (!a) throw naoExiste("Esta recarga não tem comprovante.");
  return abrir(conta, a.id, ip);
}
