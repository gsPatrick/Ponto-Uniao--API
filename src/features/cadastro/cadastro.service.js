import { Cadastro, sequelize } from "../../models/index.js";
import { invalido, naoExiste, naoPermitido } from "../../utils/app-error.js";
import { decifrarTexto } from "../../utils/cripto.js";
import { esconderCpf, verCnpj } from "../../utils/documentos.js";
import { agora } from "../../utils/relogio.js";
import { arquivosDe, prepararEnvio, ver as verArquivo } from "../arquivos/arquivos.service.js";
import { conferirCadastro } from "./cadastro-conferir.service.js";
import { ABERTO, ETAPAS, PAPEIS_ARQUIVO } from "./cadastro.constants.js";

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
function itens(c) {
  const falta = new Set(c.status === "corrigir" ? c.corrigir : []);
  const feito = ["aprovado", "concluido"].includes(c.status);
  const parte = (nome, papeis) => ({ nome, pronto: feito || (c.status === "corrigir" && !papeis.some((p) => falta.has(p))) });
  const dados = { nome: "Dados enviados", pronto: !ETAPAS[c.tipo].some((e) => falta.has(e)) };
  return c.tipo === "autonomo"
    ? [{ nome: "E-mail", pronto: true }, dados, parte("Documento", ["frente", "verso"]), parte("Selfie", ["selfie"])]
    : [{ nome: "CNPJ na Receita", pronto: true }, dados, parte("Contrato social", ["contrato"]), parte("Responsável", ["frente", "verso", "procuracao"])];
}
export async function verCadastro(conta) {
  const c = await Cadastro.findByPk(conta.id);
  if (!c) throw naoExiste("Não encontramos o seu cadastro.");
  const prontos = await arquivosDe(conta.id);
  const { respCpf, ...dados } = c.dados;
  return {
    ...dados, tipo: c.tipo, status: c.status, max: c.max, email: conta.email,
    ...(c.tipo === "autonomo" ? { cpf: esconderCpf(decifrarTexto(conta.cpfCifrado)) } : { cnpj: verCnpj(c.cnpj), respCpf: respCpf ? esconderCpf(respCpf.replace(/\D/g, "")) : "" }),
    itens: itens(c), motivo: c.motivo, corrigir: c.corrigir, motivos: c.motivos, revisao: c.revisao, enviadoEm: c.enviadoEm, decididoEm: c.decididoEm,
    arquivos: Object.fromEntries(Object.entries(prontos).map(([p, a]) => [p, verArquivo(a)])),
  };
}
export async function salvarEtapa(conta, { max, ...dados }) {
  await mudar(conta.id, ABERTO, async (c) => {
    // O CPF volta escondido para a tela; se ela devolver igual, vale o que já está guardado.
    if (dados.respCpf?.includes("•")) delete dados.respCpf;
    c.dados = { ...c.dados, ...dados };
    if (max !== undefined) c.max = Math.max(c.max, max);
  });
  return verCadastro(conta);
}
export async function pedirEnvio(conta, papel) {
  const c = await Cadastro.findByPk(conta.id);
  if (!c || !ABERTO.includes(c.status)) throw naoPermitido("cadastro-fechado", FECHADO[c?.status] || "Agora não dá para enviar arquivos.");
  const certo = papel === "nova" ? c.corrigir.find((p) => PAPEIS_ARQUIVO[c.tipo].includes(p)) : papel;
  if (!PAPEIS_ARQUIVO[c.tipo].includes(certo)) throw invalido("dado-invalido", "Este arquivo não faz parte do seu cadastro.", { campo: "papel" });
  return prepararEnvio(conta.id, certo);
}
export async function enviarCadastro(conta) {
  await mudar(conta.id, ABERTO, async (c, transaction) => {
    const prontos = await arquivosDe(conta.id, transaction);
    await conferirCadastro(c, conta, prontos);
    const velho = c.status === "corrigir" && c.corrigir.find((p) => prontos[p] && prontos[p].atualizadoEm <= c.decididoEm && (p !== "procuracao" || c.dados.vinculo === "procurador"));
    if (velho) throw naoPermitido("cadastro-incompleto", "Envie o arquivo novo que pedimos.", { campo: velho });
    Object.assign(c, { status: "analise", enviadoEm: agora(), motivo: "", corrigir: [], motivos: {}, revisao: false });
  });
  return verCadastro(conta);
}
export async function pedirRevisao(conta, revisao) {
  await mudar(conta.id, ["recusado"], async (c) => { c.revisao = revisao; });
  return verCadastro(conta);
}
