import { DOCUMENTOS_INICIAIS, LIBERAM_PUBLICAR } from "../../config/conteudo/documentos.js";
import { Op, QueryTypes } from "sequelize";
import { Alerta, Arquivo, Auditoria, Conta, Documento, Gestor, sequelize } from "../../models/index.js";
import { conflito, naoExiste, naoPermitido } from "../../utils/app-error.js";
import { diaMes } from "../../utils/calendario.js";
import { contem, palavras, semAcentoSql } from "../../utils/busca.js";
import { emPartes } from "../../utils/paginar.js";
import { agora } from "../../utils/relogio.js";
import { abrirAlerta, travarPessoa, travarUnidades } from "../alertas/alertas.service.js";
import { verAlerta } from "../alertas/alertas-decidir.service.js";
import { soltar, tirarDoDisco, ver as verArquivo } from "../arquivos/arquivos.service.js";
import { avisar } from "../avisos/avisar.service.js";
import { conteudoAgora } from "../conteudo/conteudos-ler.service.js";
import { nomeNaEpoca } from "../conteudo/listas.service.js";
import { fotosParaEquipe } from "../fotos/foto-endereco.service.js";
import { recusaDeAgora } from "../documentos/recusas.service.js";
import { anteriorDe, APROVADO, sobAlerta, VALE, VOLTOU } from "./documento-alerta.service.js";
import { donosDe } from "./equipe-pedidos.service.js";

const AREA = { autonomo: "autonomo", gestor: "empresa" };
/** A tela manda o id, o nome de agora ou o inicial. Fora da lista, o que a equipe escreveu vira o próprio documento. */
async function acharTipo(area, escrito, transaction) {
  const { versao, valor } = await conteudoAgora("documentos", transaction), acha = (l, k) => l.find((x) => x.id === escrito || x[k] === escrito)?.id;
  return { versao, tipo: acha(valor[area], "nome") ?? acha(DOCUMENTOS_INICIAIS[area], "name") ?? escrito };
}
const COM_ARQUIVO = { model: Arquivo, as: "arquivo" };
/** `anteriores`: o que valia antes da troca, para comparar. Vazio no primeiro envio. `alertas`: suspeitas que a equipe já registrou nesta conta. */
const ver = async (d, dono, arquivos, alertas = []) => ({
  id: d.id, doc: d.tipo, name: await nomeNaEpoca("documentos", dono?.area ?? "autonomo", d.tipo, d.conteudoVersao), state: d.situacao, pedido: d.pedido, motivo: d.motivo, ate: d.ate ?? "", enviadoEm: d.enviadoEm,
  arquivo: d.arquivo ? verArquivo(d.arquivo) : null, anteriores: d.anteriores.map((id) => arquivos.get(id)).filter(Boolean).map(verArquivo), de: dono ?? null, alertas,
});
const anterioresDe = async (linhas) => new Map((await Arquivo.findAll({ where: { id: linhas.flatMap((d) => d.anteriores), situacao: "pronto" } })).map((a) => [a.id, a]));
/** Suspeitas por conta, da mais nova à mais antiga. Só a equipe lê. */
async function alertasDe(contas) {
  if (!contas.length) return new Map();
  const alertas = await Alerta.findAll({ where: { contaId: contas }, order: [["abertoEm", "DESC"]] });
  return Map.groupBy(await Promise.all(alertas.map((a) => verAlerta(a))), (a) => a.conta);
}
const reler = async (linha) => { const d = await linha.reload({ include: COM_ARQUIVO }); return ver(d, (await donosDe([d.contaId])).get(d.contaId), await anterioresDe([d]), (await alertasDe([d.contaId])).get(d.contaId)); };
/** A última resposta da equipe a cada documento sai da auditoria: a linha só guarda como ele está. Pedir outro depois começa do zero, sem envio. */
const RESPOSTA = "SELECT max(u.em) FROM auditoria u WHERE u.alvo = \"Documento\".\"conta_id\"::text AND u.acao IN ('documento.aprovar','documento.recusar') AND u.detalhe->>'doc' = \"Documento\".\"tipo\"";
/** `decididos`: a aba Conferidos. */
const NA_SITUACAO = { analise: { situacao: "analise" }, pedidos: { situacao: "falta", pedido: true }, decididos: { situacao: ["ok", "falta"], enviadoEm: { [Op.ne]: null }, [Op.and]: [sequelize.literal(`EXISTS (${RESPOSTA.replace("max(u.em)", "1")})`)] }, todos: {} };
const ORDEM = { analise: ["enviadoEm", "ASC"], pedidos: ["ate", "ASC"], decididos: [sequelize.literal(`(${RESPOSTA})`), "DESC NULLS LAST"], todos: ["enviadoEm", "DESC NULLS LAST"] };
/** De quem é: o nome da pessoa, ou o da empresa e o de quem enviou. */
const DE_QUEM = (p) => sequelize.literal(`EXISTS (SELECT 1 FROM contas c LEFT JOIN autonomos a ON a.conta_id = c.id LEFT JOIN gestores g ON g.conta_id = c.id LEFT JOIN empresas e ON e.id = g.empresa_id WHERE c.id = "Documento"."conta_id" AND ${semAcentoSql("concat_ws(' ', a.nome, g.nome, e.nome)")} LIKE ${sequelize.escape(contem(p))})`);
const respostas = async (ids) => new Map(ids.length ? (await sequelize.query("SELECT d.id, u.em, u.acao FROM documentos d CROSS JOIN LATERAL (SELECT em, acao FROM auditoria WHERE alvo = d.conta_id::text AND acao IN ('documento.aprovar','documento.recusar') AND detalhe->>'doc' = d.tipo ORDER BY em DESC LIMIT 1) u WHERE d.id IN (:ids)", { replacements: { ids }, type: QueryTypes.SELECT })).map((l) => [l.id, l]) : []);
/** `empresa`: os de todos os gestores dela, inclusive de quem já saiu. `resultado`: "aprovar" ou "recusar", a última resposta da equipe. `suspeita`: há alerta que ainda segura este documento. */
export async function listarDocumentos({ situacao, conta, empresa, busca = "", limite, cursor }) {
  const gestoresDe = async (empresaId) => (await Gestor.findAll({ where: { empresaId }, attributes: ["contaId"] })).map((g) => g.contaId).filter(Boolean);
  const daEmpresa = empresa ? await gestoresDe(empresa) : null, daFicha = conta && !empresa ? await gestoresDe(conta) : []; // `conta` também aceita o id da empresa, como em /alertas
  const where = { ...NA_SITUACAO[situacao], [Op.and]: [...(NA_SITUACAO[situacao][Op.and] ?? []), ...palavras(busca).map(DE_QUEM)], ...((conta || empresa) && { contaId: daFicha.length ? daFicha : (daEmpresa ?? [conta]).filter((c) => !conta || c === conta) }) };
  const { rows, count } = await Documento.findAndCountAll({ where, include: COM_ARQUIVO, order: [ORDEM[situacao], ["id", "ASC"]], limit: limite, offset: cursor });
  const contas = [...new Set(rows.map((d) => d.contaId))], [donos, arquivos, alertas, fotos, quando] = await Promise.all([donosDe(contas), anterioresDe(rows), alertasDe(contas), fotosParaEquipe(contas), respostas(rows.map((d) => d.id))]);
  const mais = (d) => { const u = d.situacao === "analise" || !d.enviadoEm ? null : quando.get(d.id), dono = donos.get(d.contaId); return { conta: d.contaId, foto: dono?.area === "autonomo" ? fotos.get(d.contaId) ?? "" : "", decididoEm: u?.em ?? null, resultado: u ? u.acao.split(".")[1] : "", suspeita: (alertas.get(d.contaId) ?? []).some((a) => a.alvo === d.id && a.situacao !== "limpo") }; };
  return emPartes(await Promise.all(rows.map(async (d) => ({ ...(await ver(d, donos.get(d.contaId), arquivos, alertas.get(d.contaId))), ...mais(d) }))), count, { limite, cursor });
}
/** O mesmo aviso, com ou sem prazo. */
const comPrazo = (modelo, ate) => (ate ? { modelo: `${modelo}-prazo`, dados: { data: diaMes(ate) } } : { modelo });
/** O documento da empresa é pedido a um Responsável: só ele abre a tela de Documentos. */
export async function pedirDocumento(equipe, contaId, { documento, motivo, ate }, ip) {
  const d = await sequelize.transaction(async (transaction) => {
    if (LIBERAM_PUBLICAR.includes((await acharTipo("empresa", documento, transaction)).tipo)) { const empresaId = await travarPessoa(contaId, transaction); if (empresaId) await travarUnidades(empresaId, transaction); } // a de agora deixa de valer: espera quem já publicava
    const conta = await Conta.findOne({ where: { id: contaId, excluidaEm: null }, lock: transaction.LOCK.NO_KEY_UPDATE, transaction });
    if (!conta || !AREA[conta.tipo]) throw naoExiste("Não encontramos esta conta.");
    if (conta.tipo === "gestor" && !(await Gestor.count({ where: { contaId, papel: "dono", removidoEm: null }, transaction }))) throw naoPermitido("nao-responsavel", "Peça o documento a quem responde pela empresa.");
    const { tipo, versao } = await acharTipo(AREA[conta.tipo], documento, transaction);
    const antes = await Documento.findOne({ where: { contaId, tipo }, transaction });
    if (antes?.situacao === "analise") throw conflito("em-analise", "Este documento já foi enviado e espera a sua resposta.");
    if (antes && await sobAlerta(antes.id, transaction)) throw conflito("com-alerta", "Este documento está em Verificação. Responda lá antes de pedir outro.");
    // Pedido novo começa sem envio: é o que separa "falta" de "recusado" na tela da pessoa.
    const valia = antes?.situacao === "ok" && antes.arquivoId ? { anteriores: [antes.arquivoId] } : {}; // o novo será comparado com ele
    const campos = { situacao: "falta", conteudoVersao: versao, pedido: true, motivo, ate: ate ?? null, enviadoEm: null, aprovadoEm: null, decididoPor: equipe.id, ...valia };
    const linha = antes ? await antes.update(campos, { transaction }) : await Documento.create({ contaId, tipo, ...campos }, { transaction });
    await Auditoria.create({ contaId: equipe.id, acao: "documento.pedir", alvo: contaId, detalhe: { doc: tipo, motivo, ate: ate ?? "" }, ip }, { transaction });
    await avisar({ conta: contaId, ...comPrazo("documento-pedido", ate) }, transaction);
    return linha;
  });
  return reler(d);
}
export async function decidirDocumento(equipe, id, { decisao, recusa: qual, motivo: escrito, nota = "", ate, arquivo }, ip) {
  const { d, saem } = await sequelize.transaction(async (transaction) => {
    const recusa = await recusaDeAgora(qual, transaction), motivo = [recusa?.texto, escrito].filter(Boolean).join(" ");
    const { contaId, tipo } = await Documento.findByPk(id, { attributes: ["contaId", "tipo"], transaction }) ?? {};
    if (!contaId) throw naoExiste("Não encontramos este documento.");
    const empresaId = await travarPessoa(contaId, transaction); // antes do documento, na mesma ordem da reserva e do envio
    if (empresaId && LIBERAM_PUBLICAR.includes(tipo)) await travarUnidades(empresaId, transaction); // alguém que depende dele pode estar publicando agora
    const linha = await Documento.findByPk(id, { lock: true, transaction });
    if (!linha) throw naoExiste("Não encontramos este documento.");
    if (linha.situacao !== "analise") throw naoPermitido("ja-decidido", "Este documento já foi respondido.");
    if (arquivo && arquivo !== linha.arquivoId) throw conflito("arquivo-trocado", "A pessoa enviou outro arquivo agora há pouco. Abra o novo antes de responder.");
    const aprovado = decisao === "aprovar";
    const novo = linha.anteriores.length ? await Arquivo.findByPk(linha.arquivoId, { transaction }) : null;
    const suspeita = recusa?.grupo === "fraude";
    const volta = recusa?.devolve ? await anteriorDe(linha, transaction) : null;
    // O aprovado agora vale sozinho. Sem ele e sem volta, o anterior continua guardado para comparar com o próximo envio.
    const saem = novo && aprovado ? linha.anteriores.filter((x) => x !== novo.id) : novo && volta ? [novo.id] : [];
    // Com alerta, `aprovadoEm` fica: limpo o alerta, o de antes ainda pode voltar.
    // Recusar é pedir outro: o motivo novo aparece no alto de Documentos. Se o anterior voltou, nada falta, e o motivo fica no documento.
    await linha.update({ ...(aprovado ? { ...VALE, motivo: "", aprovadoEm: agora() } : volta ? { ...VALE, motivo, ...volta } : { situacao: "falta", pedido: true, motivo, ate: ate ?? null, ...(!suspeita && { aprovadoEm: null }) }), decididoPor: equipe.id }, { transaction });
    const foraDoDisco = novo ? await soltar(saem, novo.papel, transaction) : [];
    await Auditoria.create({ contaId: equipe.id, acao: `documento.${decisao}`, alvo: linha.contaId, detalhe: { doc: linha.tipo, motivo, recusa: qual ?? "", recusaNome: recusa?.nome ?? "", voltou: !!volta }, ip }, { transaction });
    if (suspeita) await abrirAlerta(equipe, { contaId, empresaId, origem: "documento", alvo: id, doc: linha.tipo, recusa: qual, nota }, ip, transaction);
    const aviso = aprovado ? APROVADO : volta ? VOLTOU : suspeita ? { modelo: "documento-suporte" } : comPrazo("documento-outro", ate);
    await avisar({ conta: linha.contaId, ...aviso }, transaction);
    return { d: linha, saem: foraDoDisco };
  });
  await tirarDoDisco(saem);
  return reler(d);
}
