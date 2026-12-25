import { DOCUMENTOS, documentoDe } from "../../config/conteudo/documentos.js";
import { recusaDe } from "../../config/conteudo/recusas.js";
import { Alerta, Arquivo, Auditoria, Conta, Documento, Gestor, sequelize } from "../../models/index.js";
import { conflito, naoExiste, naoPermitido } from "../../utils/app-error.js";
import { diaMes } from "../../utils/calendario.js";
import { emPartes } from "../../utils/paginar.js";
import { agora } from "../../utils/relogio.js";
import { abrirAlerta, travarPessoa, travarUnidades } from "../alertas/alertas.service.js";
import { verAlerta } from "../alertas/alertas-decidir.service.js";
import { soltar, tirarDoDisco, ver as verArquivo } from "../arquivos/arquivos.service.js";
import { avisar } from "../avisos/avisar.service.js";
import { anteriorDe, APROVADO, sobAlerta, VALE, VOLTOU } from "./documento-alerta.service.js";
import { donosDe } from "./equipe-pedidos.service.js";

const AREA = { autonomo: "autonomo", gestor: "empresa" };
const PROCURACAO = ["procuracao", documentoDe("empresa", "procuracao").name]; // a tela manda o id ou o nome
const COM_ARQUIVO = { model: Arquivo, as: "arquivo" };
/** `anteriores`: o que valia antes da troca, para comparar. Vazio no primeiro envio. `alertas`: suspeitas que a equipe já registrou nesta conta. */
const ver = (d, dono, arquivos, alertas = []) => ({
  id: d.id, doc: d.tipo, name: documentoDe(dono?.area ?? "autonomo", d.tipo).name, state: d.situacao, pedido: d.pedido, motivo: d.motivo, ate: d.ate ?? "", enviadoEm: d.enviadoEm,
  arquivo: d.arquivo ? verArquivo(d.arquivo) : null, anteriores: d.anteriores.map((id) => arquivos.get(id)).filter(Boolean).map(verArquivo), de: dono ?? null, alertas,
});
const anterioresDe = async (linhas) => new Map((await Arquivo.findAll({ where: { id: linhas.flatMap((d) => d.anteriores), situacao: "pronto" } })).map((a) => [a.id, a]));
/** Suspeitas por conta, da mais nova à mais antiga. Só a equipe lê. */
async function alertasDe(contas) {
  if (!contas.length) return new Map();
  const alertas = await Alerta.findAll({ where: { contaId: contas }, order: [["abertoEm", "DESC"]] });
  return Map.groupBy(alertas.map((a) => verAlerta(a)), (a) => a.conta);
}
const reler = async (linha) => { const d = await linha.reload({ include: COM_ARQUIVO }); return ver(d, (await donosDe([d.contaId])).get(d.contaId), await anterioresDe([d]), (await alertasDe([d.contaId])).get(d.contaId)); };
export async function listarDocumentos({ situacao, limite, cursor }) {
  const where = situacao === "analise" ? { situacao } : { situacao: "falta", pedido: true };
  const { rows, count } = await Documento.findAndCountAll({ where, include: COM_ARQUIVO, order: [[situacao === "analise" ? "enviadoEm" : "ate", "ASC"], ["id", "ASC"]], limit: limite, offset: cursor });
  const contas = [...new Set(rows.map((d) => d.contaId))], [donos, arquivos, alertas] = await Promise.all([donosDe(contas), anterioresDe(rows), alertasDe(contas)]);
  return emPartes(rows.map((d) => ver(d, donos.get(d.contaId), arquivos, alertas.get(d.contaId))), count, { limite, cursor });
}
const prazo = (ate) => (ate ? `Envie até ${diaMes(ate)}.` : "Veja como enviar em Documentos.");
/** O documento da empresa é pedido a um Responsável: só ele abre a tela de Documentos. */
export async function pedirDocumento(equipe, contaId, { documento, motivo, ate }, ip) {
  const d = await sequelize.transaction(async (transaction) => {
    if (PROCURACAO.includes(documento)) { const empresaId = await travarPessoa(contaId, transaction); if (empresaId) await travarUnidades(empresaId, transaction); } // a de agora deixa de valer: espera quem já publicava
    const conta = await Conta.findOne({ where: { id: contaId, excluidaEm: null }, lock: transaction.LOCK.NO_KEY_UPDATE, transaction });
    if (!conta || !AREA[conta.tipo]) throw naoExiste("Não encontramos esta conta.");
    if (conta.tipo === "gestor" && !(await Gestor.count({ where: { contaId, papel: "dono", removidoEm: null }, transaction }))) throw naoPermitido("nao-responsavel", "Peça o documento a quem responde pela empresa.");
    const tipo = DOCUMENTOS[AREA[conta.tipo]].find((x) => x.name === documento)?.id ?? documento;
    const antes = await Documento.findOne({ where: { contaId, tipo }, transaction });
    if (antes?.situacao === "analise") throw conflito("em-analise", "Este documento já foi enviado e espera a sua resposta.");
    if (antes && await sobAlerta(antes.id, transaction)) throw conflito("com-alerta", "Há um alerta sobre este documento. Responda o alerta antes de pedir outro.");
    // Pedido novo começa sem envio: é o que separa "falta" de "recusado" na tela da pessoa.
    const valia = antes?.situacao === "ok" && antes.arquivoId ? { anteriores: [antes.arquivoId] } : {}; // o novo será comparado com ele
    const campos = { situacao: "falta", pedido: true, motivo, ate: ate ?? null, enviadoEm: null, aprovadoEm: null, decididoPor: equipe.id, ...valia };
    const linha = antes ? await antes.update(campos, { transaction }) : await Documento.create({ contaId, tipo, ...campos }, { transaction });
    await Auditoria.create({ contaId: equipe.id, acao: "documento.pedir", alvo: contaId, detalhe: { doc: tipo, motivo, ate: ate ?? "" }, ip }, { transaction });
    await avisar({ conta: contaId, tipo: "evento", titulo: "Precisamos de um documento", texto: prazo(ate) }, transaction);
    return linha;
  });
  return reler(d);
}
export async function decidirDocumento(equipe, id, { decisao, recusa: qual, motivo: escrito, nota = "", ate, arquivo }, ip) {
  const recusa = recusaDe(qual), motivo = [recusa?.texto, escrito].filter(Boolean).join(" ");
  const { d, saem } = await sequelize.transaction(async (transaction) => {
    const { contaId, tipo } = await Documento.findByPk(id, { attributes: ["contaId", "tipo"], transaction }) ?? {};
    if (!contaId) throw naoExiste("Não encontramos este documento.");
    const empresaId = await travarPessoa(contaId, transaction); // antes do documento, na mesma ordem da reserva e do envio
    if (empresaId && tipo === "procuracao") await travarUnidades(empresaId, transaction); // o procurador pode estar publicando agora
    const linha = await Documento.findByPk(id, { lock: true, transaction });
    if (!linha) throw naoExiste("Não encontramos este documento.");
    if (linha.situacao !== "analise") throw naoPermitido("ja-decidido", "Este documento não está esperando resposta.");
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
    await Auditoria.create({ contaId: equipe.id, acao: `documento.${decisao}`, alvo: linha.contaId, detalhe: { doc: linha.tipo, motivo, recusa: qual ?? "", voltou: !!volta }, ip }, { transaction });
    if (suspeita) await abrirAlerta(equipe, { contaId, empresaId, origem: "documento", alvo: id, doc: linha.tipo, recusa: qual, nota }, ip, transaction);
    const aviso = aprovado ? APROVADO : volta ? VOLTOU : suspeita ? { titulo: "Documento não aceito", texto: "Fale com o suporte para saber o que fazer." } : { titulo: "Precisamos de outro envio", texto: prazo(ate) };
    await avisar({ conta: linha.contaId, tipo: "evento", ...aviso }, transaction);
    return { d: linha, saem: foraDoDisco };
  });
  await tirarDoDisco(saem);
  return reler(d);
}
