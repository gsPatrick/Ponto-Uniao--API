/** "Ver dados" da ficha: o que a tela mantém escondido. Cada consulta fica na auditoria, sem os dados. */
import { Auditoria, Autonomo, Conta, Empresa, Gestor } from "../../models/index.js";
import { naoExiste } from "../../utils/app-error.js";
import { decifrarTexto } from "../../utils/cripto.js";
import { verCnpj, verCpf } from "../../utils/documentos.js";
import { agora } from "../../utils/relogio.js";
import { chaveDe } from "../pagamentos/pix.service.js";

const cpfDe = (conta) => (conta?.cpfCifrado ? verCpf(decifrarTexto(conta.cpfCifrado)) : "");
async function daPessoa(id) {
  const conta = await Conta.findOne({ where: { id, tipo: "autonomo", excluidaEm: null } }), a = conta && await Autonomo.findByPk(id);
  return a && { cpf: cpfDe(conta), email: conta.email, celular: conta.celular, pix: a.pixCifrado ? { tipo: a.pixTipo, chave: chaveDe(a) } : null };
}
/** `cpfDeQuemAssina`: o do dono que criou a conta. Vazio na empresa encerrada, que já não tem os dados das pessoas. */
async function daEmpresa(id) {
  const e = await Empresa.findByPk(id);
  if (!e) return null;
  const dono = await Gestor.findOne({ where: { empresaId: id, papel: "dono", removidoEm: null }, order: [["criadoEm", "ASC"], ["id", "ASC"]] });
  return { cnpj: verCnpj(e.cnpj ?? ""), razao: e.razao ?? "", email: e.email, telefone: e.telefone, cpfDeQuemAssina: cpfDe(dono?.contaId && await Conta.findByPk(dono.contaId)) };
}
export async function dadosDaConta(equipe, area, id, ip) {
  const dados = await (area === "empresa" ? daEmpresa(id) : daPessoa(id));
  if (!dados) throw naoExiste("Não encontramos esta conta.");
  await Auditoria.create({ contaId: equipe.id, acao: "conta.ver", alvo: id, detalhe: { area }, ip, em: agora() });
  return { id, area, ...dados };
}
