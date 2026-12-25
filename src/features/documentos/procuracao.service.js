/**
 * Quem abriu a conta com procuração só publica, e só aumenta lugares, com ela aprovada. Vale o vínculo da pessoa (`gestores.vinculo`):
 * sócio, convidado e quem a equipe ainda não sabe não dependem dela. O resto do que o procurador faz continua.
 * Regra PROCURADOR_PRECISA_PROCURACAO, a de agora. No cadastro, a aprovação da equipe já aprova a procuração enviada.
 */
import { documentoDe } from "../../config/conteudo/documentos.js";
import { Gestor } from "../../models/index.js";
import { naoPermitido } from "../../utils/app-error.js";
import { sobAlerta } from "../equipe-apoio/documento-alerta.service.js";
import { regrasAgora } from "../regras/regras.service.js";
import { contasDe } from "../suporte/quem.service.js";
import { estadoDe, lerDasContas } from "./documentos.service.js";

const DOC = "procuracao";
const PEDE = "Para publicar ou aumentar lugares, ";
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
/** null, ou { estado, texto } do que impede esta pessoa de publicar. */
export async function faltaProcuracao({ id }, transaction) {
  const g = await Gestor.findByPk(id, { attributes: ["id", "empresaId", "contaId", "papel", "vinculo"], transaction });
  if (g?.vinculo !== "procurador" || !(await regrasAgora(transaction)).valores.PROCURADOR_PRECISA_PROCURACAO) return null;
  const estado = await estadoDaProcuracao(g, transaction);
  return estado === "ok" ? null : { estado, texto: TEXTO[estado](g.papel === "dono") };
}
/** Chamar com a unidade travada, como `exigirEmpresaVerificada`: quem recusa, pede outra ou troca a procuração espera por ela. */
export async function exigirProcuracao(gestor, transaction) {
  const falta = await faltaProcuracao(gestor, transaction);
  if (falta) throw naoPermitido("sem-procuracao", falta.texto, { doc: DOC, estado: falta.estado });
}
/** Alguém da empresa ainda não pode publicar por isto? Para nenhum aviso prometer o que não vale para todos. */
export async function procuradorParado(empresaId, transaction) {
  for (const g of await Gestor.findAll({ where: { empresaId, vinculo: "procurador", removidoEm: null }, attributes: ["id"], transaction })) if (await faltaProcuracao(g, transaction)) return true;
  return false;
}
