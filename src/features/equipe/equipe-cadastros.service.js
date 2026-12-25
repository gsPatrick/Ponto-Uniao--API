import { Auditoria, Cadastro, Conta, sequelize } from "../../models/index.js";
import { invalido, naoExiste, naoPermitido } from "../../utils/app-error.js";
import { decifrarTexto } from "../../utils/cripto.js";
import { verCnpj, verCpf } from "../../utils/documentos.js";
import { log } from "../../utils/log.js";
import { agora } from "../../utils/relogio.js";
import { arquivosDe, ver as verArquivo } from "../arquivos/arquivos.service.js";
import { ETAPAS } from "../cadastro/cadastro.constants.js";
import { papeisDe } from "../cadastro/cadastro.service.js";
import { comEnvio, documentosDoCadastro } from "../documentos/exigencia.service.js";
import { primeiroNome } from "../../utils/nome.js";
import { tentarEmail } from "../emails/emails.service.js";

const comConta = { model: Conta, as: "conta", attributes: ["id", "email", "cpfCifrado"] };

export async function listarCadastros({ situacao, limite, pagina }) {
  const where = situacao === "revisao" ? { status: "recusado", revisao: true } : { status: situacao };
  const { rows, count } = await Cadastro.findAndCountAll({ where, include: comConta, order: [["enviadoEm", "ASC"]], limit: limite, offset: (pagina - 1) * limite });
  return { total: count, itens: rows.map((c) => ({ id: c.contaId, tipo: c.tipo, status: c.status, revisao: c.revisao, nome: c.dados.nome || "", email: c.conta.email, enviadoEm: c.enviadoEm })) };
}
/** Quem abre um cadastro vê dados sensíveis: fica registrado. */
export async function abrirCadastro(equipe, id, ip) {
  const c = await Cadastro.findByPk(id, { include: comConta });
  if (!c || c.status === "email") throw naoExiste();
  await Auditoria.create({ contaId: equipe.id, acao: "cadastro.abrir", alvo: id, ip });
  const arquivos = await arquivosDe(id);
  return {
    id, tipo: c.tipo, status: c.status, revisao: c.revisao, motivo: c.motivo, corrigir: c.corrigir, motivos: c.motivos, enviadoEm: c.enviadoEm, email: c.conta.email, dados: c.dados,
    ...(c.tipo === "autonomo" ? { cpf: verCpf(decifrarTexto(c.conta.cpfCifrado)) } : { cnpj: verCnpj(c.cnpj) }),
    documentos: c.status === "concluido" ? [] : comEnvio(await documentosDoCadastro(c), arquivos), // o que era exigido de quem começou naquele dia
    arquivos: Object.fromEntries(Object.entries(arquivos).map(([p, a]) => [p, verArquivo(a)])),
  };
}
const NOVO = { aprovar: "aprovado", corrigir: "corrigir", recusar: "recusado" };
const MODELO = { aprovado: "cadastro-aprovado", corrigir: "cadastro-corrigir", recusado: "cadastro-recusado" };
export async function decidirCadastro(equipe, id, { decisao, motivo = "", corrigir = [], motivos = {} }, ip) {
  const status = NOVO[decisao];
  const c = await sequelize.transaction(async (transaction) => {
    const linha = await Cadastro.findByPk(id, { lock: true, transaction });
    if (!linha) throw naoExiste();
    if (linha.status !== "analise" && !(linha.status === "recusado" && linha.revisao)) throw naoPermitido("ja-decidido", "Este cadastro não está esperando resposta.");
    const cabe = [...await papeisDe(linha, transaction), ...ETAPAS[linha.tipo]];
    if (corrigir.some((p) => !cabe.includes(p))) throw invalido("dado-invalido", "Este item não faz parte deste cadastro.", { campo: "corrigir" });
    if (Object.keys(motivos).some((p) => !corrigir.includes(p))) throw invalido("dado-invalido", "Há um motivo para algo que não foi pedido.", { campo: "motivos" });
    await linha.update({ status, motivo, corrigir, motivos, revisao: false, decididoEm: agora(), decididoPor: equipe.id }, { transaction });
    await Auditoria.create({ contaId: equipe.id, acao: `cadastro.${decisao}`, alvo: id, detalhe: { motivo, corrigir, motivos }, ip }, { transaction });
    return linha;
  });
  const { email } = await Conta.findByPk(id, { attributes: ["email"] });
  await tentarEmail(email, MODELO[status], { area: c.tipo, nome: primeiroNome(c.dados.respNome ?? c.dados.nome), motivoTexto: motivo });
  return { id, status: c.status };
}
