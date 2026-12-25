/**
 * Quem abriu a conta com procuração só publica, e só aumenta lugares, com ela aprovada. Vale o vínculo da pessoa (`gestores.vinculo`):
 * o sócio e quem a equipe ainda não sabe não dependem dela. O convidado depende quando a empresa foi aberta por procurador e não tem sócio
 * validado: quem não pode publicar não resolve convidando outra pessoa, ou outro e-mail seu. O resto do que cada um faz continua.
 * Regra PROCURADOR_PRECISA_PROCURACAO, a de agora. No cadastro, a aprovação da equipe já aprova a procuração enviada.
 */
import { documentoDe } from "../../config/conteudo/documentos.js";
import { Conta, Gestor } from "../../models/index.js";
import { naoPermitido } from "../../utils/app-error.js";
import { sobAlerta } from "../equipe-apoio/documento-alerta.service.js";
import { regrasAgora } from "../regras/regras.service.js";
import { contasDe } from "../suporte/quem.service.js";
import { estadoDe, lerDasContas } from "./documentos.service.js";

const DOC = "procuracao";
const PEDE = "Para publicar ou aumentar lugares, ";
const CONVIDADO = (dono) => (dono ? `${PEDE}a empresa precisa enviar a procuração em Documentos. Ela vale quando a nossa equipe aprovar.` : `${PEDE}a empresa precisa enviar a procuração. Peça ao Responsável pela conta para enviar em Documentos.`);
const TEXTO = {
  falta: (dono) => (dono ? `${PEDE}envie a procuração em Documentos. Ela vale quando a nossa equipe aprovar.` : `${PEDE}falta uma procuração aprovada. Peça ao Responsável pela conta para enviar em Documentos.`),
  analise: () => `${PEDE}espere a aprovação da procuração. Ela está em análise.`,
  suporte: () => `${PEDE}falta uma procuração aprovada. Fale com o suporte para saber o que fazer.`,
};
/**
 * "ok", "analise", "falta" (nunca enviada, vencida ou recusada) ou "suporte" (não dá para enviar outra agora).
 * Olha todos os gestores, e não só os Responsáveis: tirar o papel de quem enviou a última não pode fazer a de antes voltar a valer.
 */
export async function estadoDaProcuracao(gestor, transaction) {
  const lidos = await lerDasContas(await contasDe({ gestor }, null, transaction), transaction);
  const estado = estadoDe(documentoDe("empresa", DOC), lidos), linha = lidos.linhas.get(DOC);
  return estado === "falta" && linha && await sobAlerta(linha.id, transaction) ? "suporte" : estado;
}
/**
 * A empresa só tem procurador? O que já saiu também conta: ele não se livra da regra tirando a si mesmo. Sócio validado é quem está na empresa,
 * com a conta em uso e o contrato social aprovado. Se ele sai, os convidados passam a esperar a procuração.
 */
async function soProcurador(empresaId, transaction) {
  const gestores = await Gestor.findAll({ where: { empresaId, vinculo: ["procurador", "socio"] }, include: { model: Conta, as: "conta", attributes: ["situacao", "excluidaEm", "exclusaoPedidaEm"] }, transaction });
  if (!gestores.some((g) => g.vinculo === "procurador")) return false;
  const socio = gestores.some((g) => g.vinculo === "socio" && !g.removidoEm && g.conta?.situacao === "ativa" && !g.conta.excluidaEm && !g.conta.exclusaoPedidaEm);
  return !socio || estadoDe(documentoDe("empresa", "contrato-social"), await lerDasContas(await contasDe({ gestor: { empresaId } }, null, transaction), transaction)) !== "ok";
}
/** null, ou { estado, texto } do que impede esta pessoa de publicar. */
export async function faltaProcuracao({ id }, transaction) {
  const g = await Gestor.findByPk(id, { attributes: ["id", "empresaId", "contaId", "papel", "vinculo"], transaction });
  if (!["procurador", "convidado"].includes(g?.vinculo) || !(await regrasAgora(transaction)).valores.PROCURADOR_PRECISA_PROCURACAO) return null;
  if (g.vinculo === "convidado" && !(await soProcurador(g.empresaId, transaction))) return null;
  const estado = await estadoDaProcuracao(g, transaction);
  return estado === "ok" ? null : { estado, texto: (estado === "falta" && g.vinculo === "convidado" ? CONVIDADO : TEXTO[estado])(g.papel === "dono") };
}
/** Chamar com a unidade travada, como `exigirEmpresaVerificada`: quem recusa, pede outra ou troca a procuração espera por ela. */
export async function exigirProcuracao(gestor, transaction) {
  const falta = await faltaProcuracao(gestor, transaction);
  if (falta) throw naoPermitido("sem-procuracao", falta.texto, { doc: DOC, estado: falta.estado });
}
/** Alguém da empresa ainda não pode publicar por isto? Para nenhum aviso prometer o que não vale para todos. */
export async function procuradorParado(empresaId, transaction) {
  for (const g of await Gestor.findAll({ where: { empresaId, vinculo: ["procurador", "convidado"], removidoEm: null }, attributes: ["id"], transaction })) if (await faltaProcuracao(g, transaction)) return true;
  return false;
}
