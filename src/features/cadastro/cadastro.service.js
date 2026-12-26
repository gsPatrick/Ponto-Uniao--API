import { Cadastro, sequelize } from "../../models/index.js";
import { invalido, naoExiste, naoPermitido } from "../../utils/app-error.js";
import { decifrarTexto } from "../../utils/cripto.js";
import { esconderCpf, verCnpj } from "../../utils/documentos.js";
import { agora } from "../../utils/relogio.js";
import { arquivosDe, prepararEnvio, ver as verArquivo } from "../arquivos/arquivos.service.js";
import { conferirLimite, escolher } from "../conteudo/listas.service.js";
import { conferirCadastro } from "./cadastro-conferir.service.js";
import { comEnvio, documentosDoCadastro } from "../documentos/exigencia.service.js";
import { ABERTO, ETAPAS } from "./cadastro.constants.js";

const FECHADO = { analise: "Seu cadastro está em análise. Espere a resposta para mudar algo.", aprovado: "Seu cadastro já foi aprovado.", concluido: "Seu cadastro já foi concluído." };

/** Trava a linha: dois aparelhos salvando juntos não perdem campo. */
async function mudar(contaId, situacoes, fn) {
  return sequelize.transaction(async (transaction) => {
    const c = await Cadastro.findByPk(contaId, { lock: true, transaction });
    if (!c) throw naoExiste("Não encontramos o seu cadastro.");
    if (!situacoes.includes(c.status)) throw naoPermitido("cadastro-fechado", FECHADO[c.status] || "Agora não dá para fazer isso.");
    await fn(c, transaction);
    await c.save({ transaction });
    return c;
  });
}
/** Os itens da tela "Em análise". */
function itens(c, docs) {
  const falta = new Set(c.status === "corrigir" ? c.corrigir : []);
  const feito = ["aprovado", "concluido"].includes(c.status);
  const parte = (nome, papeis) => ({ nome, pronto: feito || (c.status === "corrigir" && !papeis.some((p) => falta.has(p))) });
  const dados = { nome: "Dados enviados", pronto: !ETAPAS[c.tipo].some((e) => falta.has(e)) };
  // O opcional que a pessoa não enviou não aparece como pendente.
  const conta = docs.filter((d) => d.exigido || d.enviado), contrato = conta.some((d) => d.id === "contrato-social"), outros = conta.filter((d) => d.papeis[0].startsWith("doc:")).map((d) => parte(d.nome, d.papeis));
  return c.tipo === "autonomo"
    ? [{ nome: "E-mail", pronto: true }, dados, parte("Documento", ["frente", "verso"]), parte("Selfie", ["selfie"]), ...outros]
    : [{ nome: "CNPJ na Receita", pronto: true }, dados, ...(contrato ? [parte("Contrato social", ["contrato"])] : []), parte("Responsável", ["frente", "verso", "procuracao"]), ...outros];
}
export async function verCadastro(conta) {
  const c = await Cadastro.findByPk(conta.id);
  if (!c) throw naoExiste("Não encontramos o seu cadastro.");
  const prontos = await arquivosDe(conta.id);
  const { respCpf, ...dados } = c.dados, docs = comEnvio(await documentosDoCadastro(c), prontos);
  return {
    ...dados, tipo: c.tipo, status: c.status, max: c.max, email: conta.email,
    ...(c.tipo === "autonomo" ? { cpf: esconderCpf(decifrarTexto(conta.cpfCifrado)) } : { cnpj: verCnpj(c.cnpj), respCpf: respCpf ? esconderCpf(respCpf.replace(/\D/g, "")) : "" }),
    documentos: docs, itens: itens(c, docs), motivo: c.motivo, corrigir: c.corrigir, motivos: c.motivos, revisao: c.revisao, enviadoEm: c.enviadoEm, decididoEm: c.decididoEm,
    arquivos: Object.fromEntries(Object.entries(prontos).map(([p, a]) => [p, verArquivo(a)])),
  };
}
export async function salvarEtapa(conta, { max, ...dados }) {
  await mudar(conta.id, ABERTO, async (c, transaction) => {
    if (dados.transporte) dados.transporte = (await escolher("opcoes", "transporte", dados.transporte, { campo: "transporte", erro: "Escolha uma das opções.", atual: c.dados.transporte }, transaction)).id;
    if (dados.segmento) dados.segmento = (await escolher("opcoes", "segmentos", dados.segmento, { campo: "segmento", erro: "Escolha um dos tipos.", atual: c.dados.segmento }, transaction)).id;
    await conferirLimite("experiencias", dados.experiencias, "experiencias", transaction);
    // O CPF volta escondido para a tela; se ela devolver igual, vale o que já está guardado.
    if (dados.respCpf?.includes("•")) delete dados.respCpf;
    c.dados = { ...c.dados, ...dados };
    if (max !== undefined) c.max = Math.max(c.max, max);
  });
  return verCadastro(conta);
}
/** Os de sempre e os que o painel acrescentou. O contrato desligado não se envia. */
export async function papeisDe(c, transaction) {
  const docs = (await documentosDoCadastro({ tipo: c.tipo, conteudoVersao: c.conteudoVersao, dados: { ...c.dados, vinculo: "procurador" } }, transaction));
  return docs.flatMap((d) => d.papeis);
}
export async function pedirEnvio(conta, papel) {
  const c = await Cadastro.findByPk(conta.id);
  if (!c || !ABERTO.includes(c.status)) throw naoPermitido("cadastro-fechado", FECHADO[c?.status] || "Agora não dá para enviar arquivos.");
  const cabem = await papeisDe(c), certo = papel === "nova" ? c.corrigir.find((p) => cabem.includes(p)) : papel;
  if (!cabem.includes(certo)) throw invalido("dado-invalido", "Este arquivo não faz parte do seu cadastro.", { campo: "papel" });
  return prepararEnvio(conta.id, certo);
}
export async function enviarCadastro(conta) {
  await mudar(conta.id, ABERTO, async (c, transaction) => {
    const prontos = await arquivosDe(conta.id, transaction);
    await conferirCadastro(c, conta, prontos, await documentosDoCadastro(c, transaction));
    const velho = c.status === "corrigir" && c.corrigir.find((p) => prontos[p] && prontos[p].atualizadoEm <= c.decididoEm && (p !== "procuracao" || c.dados.vinculo === "procurador"));
    if (velho) throw naoPermitido("cadastro-incompleto", "Envie o arquivo novo que pedimos.", { campo: velho });
    Object.assign(c, { status: "analise", enviadoEm: agora(), motivo: "", corrigir: [], motivos: {}, revisao: false });
  });
  return verCadastro(conta);
}
export async function pedirRevisao(conta, revisao) {
  await mudar(conta.id, ["recusado"], async (c) => { if (c.revisao !== revisao) c.revisaoEm = revisao ? agora() : null; c.revisao = revisao; });
  return verCadastro(conta);
}
