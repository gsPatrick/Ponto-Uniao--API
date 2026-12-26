/** A lista do que falta pagar às pessoas. Quem marca feito ou devolvido é ganhos: aqui só se vê, se confere e se mostra a chave. */
import { Auditoria, Repasse, sequelize } from "../../models/index.js";
import { conflito, naoExiste, naoPermitido } from "../../utils/app-error.js";
import { contem, palavras, semAcentoSql } from "../../utils/busca.js";
import { reais } from "../../utils/horas.js";
import { emPartes } from "../../utils/paginar.js";
import { esconderChave } from "../../utils/pix.js";
import { Valor, planilha } from "../../utils/planilha.js";
import { agora } from "../../utils/relogio.js";
import { diaEm, momentoEm } from "../../utils/tempo.js";
import { comItens, consulta, ehCredito } from "../ganhos/ganhos-lista.service.js";
import { CAMPOS_ALERTA, COM_ALERTA, alertaDoPix, desdeRecente, verAlerta } from "../pagamentos/chave-alerta.service.js";
import { DA_EQUIPE, FILAS_DE_PIX } from "../pagamentos/pix-filas.js";
import { chaveDe, travarCarteira } from "../pagamentos/pix.service.js";
import { semVerificacaoSql } from "../alertas/alertas.service.js";
import { fotosParaEquipe } from "../fotos/foto-endereco.service.js";

const NOME_SITUACAO = { enviando: "Falta pagar", pago: "Feito", falhou: "Devolvido" };
const TIPO = { semanal: "Da semana", antecipado: "Antecipação" };
const dinheiroDe = (l) => ({
  id: l.id, conta: l.conta_id, nome: l.nome, tipo: l.tipo, early: l.tipo === "antecipado", ...(ehCredito(l.id_externo) && { credito: true }), date: l.dia, situacao: l.situacao, motivo: l.motivo,
  total: reais(l.centavos), fee: reais(l.taxa_centavos), missoes: l.missoes, regraVersao: l.regra_versao, chave: l.chave_mascarada, pixTipo: l.pix_tipo, pedidoEm: l.criado_em, pagoEm: l.pago_em, idBanco: l.id_externo,
  ...(l.tipo === "antecipado" && l.situacao === "enviando" && { ate: l.previsto_em, atrasado: !!l.previsto_em && l.previsto_em < agora() }),
  alerta: verAlerta(l), modo: l.modo, ...(l.devolvido_centavos > 0 && { voltou: reais(l.devolvido_centavos) }), ...(l.devolucao_a_conferir_em && { conferirDevolucao: l.devolucao_a_conferir_em }), ...(l.espera_motivo && { espera: { motivo: l.espera_motivo, desde: l.espera_desde } }),
});
async function filtrar({ conta, fila, situacao, tipo, busca, de, ate, alerta }) {
  const valores = { conta, situacao, tipo, de, ate, recente: await desdeRecente() };
  const onde = [conta && "r.conta_id = :conta", fila ? FILAS_DE_PIX[fila] : situacao !== "todas" && "r.situacao = :situacao", tipo !== "todos" && "r.tipo = :tipo", de && "r.dia >= :de", ate && "r.dia <= :ate", alerta && `coalesce(${COM_ALERTA}, false) = ${alerta === "sim"}`].filter(Boolean);
  palavras(busca).forEach((p, i) => { valores[`p${i}`] = contem(p); onde.push(`${semAcentoSql("a.nome")} LIKE :p${i}`); });
  return { valores, de: `FROM repasses r JOIN autonomos a ON a.conta_id = r.conta_id ${onde.length ? `WHERE ${onde.join(" AND ")}` : ""}` };
}
/** Quem recebe, uma consulta por página: foto, conta em verificação e o que está retido hoje. */
async function comPessoas(itens) {
  const contas = [...new Set(itens.map((i) => i.conta))];
  if (!contas.length) return itens;
  const [fotos, linhas] = await Promise.all([fotosParaEquipe(contas), consulta(`SELECT c.id, NOT ${semVerificacaoSql("c.id")} AS verificando,
      (SELECT coalesce(sum(g.centavos), 0) FROM ganhos g JOIN retencoes x ON x.ganho_id = g.id AND x.situacao IN ('analise','contestado') WHERE g.conta_id = c.id AND g.repasse_id IS NULL)::bigint AS retido FROM contas c WHERE c.id IN (:contas)`, { contas })]);
  const de = new Map(linhas.map((l) => [l.id, l]));
  return itens.map((i) => ({ ...i, foto: fotos.get(i.conta) ?? "", emVerificacao: de.get(i.conta).verificando, retido: reais(de.get(i.conta).retido) }));
}
const CAMPOS = `r.*, a.nome, a.pix_tipo, (SELECT count(*)::int FROM ganhos g WHERE g.repasse_id = r.id) AS missoes, ${CAMPOS_ALERTA}`;
const ordem = ({ situacao, fila }) => (fila || ["enviando", "falhou"].includes(situacao) ? "r.criado_em, r.id" : "r.dia DESC, a.nome, r.id");
export async function listar(q) {
  const f = await filtrar(q);
  const [linhas, [soma]] = await Promise.all([
    consulta(`SELECT ${CAMPOS} ${f.de} ORDER BY ${ordem(q)} LIMIT :limite OFFSET :cursor`, { ...f.valores, limite: q.limite, cursor: q.cursor }),
    consulta(`SELECT count(*)::int AS total, coalesce(sum(r.centavos), 0)::bigint AS centavos ${f.de}`, f.valores),
  ]);
  return { ...emPartes(await comPessoas(linhas.map(dinheiroDe)), soma.total, q), soma: reais(soma.centavos) };
}
/** Tem dinheiro confirmado e nenhuma chave: fica fora do Pix da semana até cadastrar uma. */
const SEM_CHAVE = "FROM ganhos g JOIN autonomos a ON a.conta_id = g.conta_id WHERE g.repasse_id IS NULL AND a.pix_cifrado IS NULL AND g.centavos > 0";
export async function semana() {
  const [[fila], [antes], semChave, [depois], [alerta]] = await Promise.all([
    consulta(`SELECT count(*)::int AS quantos, coalesce(sum(centavos), 0)::bigint AS centavos, min(dia)::text AS dia FROM repasses r WHERE ${FILAS_DE_PIX.pixDaSemana}`),
    consulta(`SELECT count(*)::int AS quantos, coalesce(sum(centavos), 0)::bigint AS centavos, min(previsto_em) AS ate FROM repasses r WHERE ${FILAS_DE_PIX.antecipacoes}`),
    consulta(`SELECT a.conta_id AS conta, a.nome, sum(g.centavos)::bigint AS centavos ${SEM_CHAVE} GROUP BY 1, 2 ORDER BY 3 DESC, 2 LIMIT 100`),
    consulta("SELECT count(DISTINCT g.conta_id)::int AS quantos, coalesce(sum(g.centavos), 0)::bigint AS centavos, min(g.repasse_previsto)::text AS dia FROM ganhos g JOIN autonomos a ON a.conta_id = g.conta_id WHERE g.repasse_id IS NULL AND a.pix_cifrado IS NOT NULL AND NOT EXISTS (SELECT 1 FROM retencoes x WHERE x.ganho_id = g.id AND x.situacao IN ('analise','contestado'))"),
    consulta(`SELECT count(*)::int AS quantos, coalesce(sum(r.centavos), 0)::bigint AS centavos FROM repasses r JOIN autonomos a ON a.conta_id = r.conta_id WHERE r.situacao = 'enviando' AND ${DA_EQUIPE} AND ${COM_ALERTA}`, { recente: await desdeRecente() }),
  ]);
  return {
    dia: fila.dia, pagar: { quantos: fila.quantos, total: reais(fila.centavos) },
    antecipacoes: { quantos: antes.quantos, total: reais(antes.centavos), ate: antes.ate },
    comAlerta: { quantos: alerta.quantos, total: reais(alerta.centavos) },
    proximo: { dia: depois.dia, quantos: depois.quantos, total: reais(depois.centavos) },
    semChave: semChave.map((l) => ({ conta: l.conta, nome: l.nome, total: reais(l.centavos) })),
  };
}
export async function ver(id) {
  const r = await Repasse.findByPk(id);
  if (!r) throw naoExiste("Não encontramos este Pix.");
  const [linha] = await consulta(`SELECT ${CAMPOS} FROM repasses r JOIN autonomos a ON a.conta_id = r.conta_id WHERE r.id = :id`, { id, recente: await desdeRecente() });
  const [{ items }] = await comItens([r]);
  return { ...(await comPessoas([dinheiroDe(linha)]))[0], items };
}
/**
 * A chave inteira, só enquanto há Pix a fazer, e cada consulta fica registrada.
 * Se a pessoa trocou a chave depois do pedido, vale a de agora: é para lá que o dinheiro precisa ir.
 */
export async function mostrarChave(equipe, id, ip) {
  const alvo = await Repasse.findByPk(id, { attributes: ["contaId"] });
  if (!alvo) throw naoExiste("Não encontramos este Pix.");
  return sequelize.transaction(async (transaction) => {
    const autonomo = await travarCarteira(alvo.contaId, transaction);
    const r = await Repasse.findByPk(id, { lock: true, transaction });
    if (r.situacao !== "enviando") throw conflito("situacao", r.situacao === "pago" ? "Este Pix já foi marcado como feito." : "Este Pix foi devolvido. Reenvie antes de pagar.");
    const chave = chaveDe(autonomo);
    if (!chave) throw naoPermitido("sem-chave", "A pessoa está sem chave Pix.");
    const mascarada = esconderChave(chave), outra = mascarada !== r.chaveMascarada, alerta = await alertaDoPix(id, transaction);
    const trocou = outra || alerta?.motivo === "trocada-depois-do-pedido";
    if (outra) await r.update({ chaveMascarada: mascarada }, { transaction });
    await Auditoria.create({ contaId: equipe.id, acao: "pix.ver-chave", alvo: id, detalhe: { conta: alvo.contaId, chave: mascarada, trocou }, ip, em: agora() }, { transaction });
    return { id, nome: autonomo.nome, tipo: autonomo.pixTipo, chave, total: reais(r.centavos), trocou, alerta };
  });
}
const LINHAS_MAX = 5000;
/** Para conferir com o extrato do banco. A chave vai escondida: arquivo baixado escapa do registro. */
export async function csv(equipe, q, ip) {
  const f = await filtrar(q);
  const linhas = await consulta(`SELECT ${CAMPOS} ${f.de} ORDER BY ${ordem(q)} LIMIT ${LINHAS_MAX}`, f.valores).then((ls) => ls.map((l) => ({ ...l, alerta: verAlerta(l) })));
  await Auditoria.create({ contaId: equipe.id, acao: "pix.planilha", alvo: "repasses", detalhe: { situacao: q.situacao, tipo: q.tipo, ...(q.fila && { fila: q.fila }), ...(q.conta && { conta: q.conta }), linhas: linhas.length }, ip, em: agora() });
  return planilha(["Pessoa", "Tipo", "Dia", "Chave Pix", "Missões", "Taxa", "Valor do Pix", "Situação", "Pago em", "Motivo", "Alerta da chave", "Chave trocada em", "Trocada por", "Chave anterior"], linhas.map(({ alerta, ...l }) => [
    l.nome, TIPO[l.tipo], l.dia, l.chave_mascarada, l.missoes, new Valor(l.taxa_centavos), new Valor(l.centavos), NOME_SITUACAO[l.situacao], l.pago_em ? diaEm(l.pago_em) : "", l.motivo,
    ...(alerta ? [alerta.texto, momentoEm(alerta.trocadaEm).replace("T", " "), alerta.quem === "equipe" ? "Equipe" : "A própria pessoa", alerta.anterior] : ["", "", "", ""]),
  ]));
}
/** Uma por vez, cada uma na sua transação: uma que mudou no meio do caminho não desfaz as outras. */
export async function emLote(ids, fn) {
  const placar = { feitos: [], falhas: [] };
  for (const id of new Set(ids)) try { await fn(id); placar.feitos.push(id); } catch (e) {
    if (!e.statusCode) throw e;
    placar.falhas.push({ id, error: e.code, message: e.message, ...e.extra });
  }
  return placar;
}
