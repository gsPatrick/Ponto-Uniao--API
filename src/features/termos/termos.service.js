import { LEGAL_CHANGES, LEGAL_DATE, legalFor } from "../../config/conteudo/legal-meta.js";
import { DOCUMENTOS_LEGAIS, VERSAO_LEGAL } from "../../config/regras.js";
import { Aceite, Gestor } from "../../models/index.js";
import { diaEm } from "../../utils/tempo.js";
import { exigirResponsavel } from "../suporte/quem.service.js";

/** Do mais novo para o mais antigo. Na empresa, vale o aceite de qualquer Responsável, com o nome de quem aceitou. */
export async function aceitesDe(contaId) {
  const g = await Gestor.findOne({ where: { contaId } });
  const donos = g ? await Gestor.findAll({ where: { empresaId: g.empresaId, papel: "dono" }, attributes: ["contaId", "nome"] }) : [];
  const nomes = new Map(donos.map((d) => [d.contaId, d.nome]));
  const lista = await Aceite.findAll({ where: { contaId: g ? [...nomes.keys()].filter(Boolean) : contaId }, order: [["criadoEm", "DESC"], ["id", "ASC"]] });
  return lista.map((a) => ({ versao: a.versao, em: diaEm(a.criadoEm), ...(g && { quem: nomes.get(a.contaId) }) }));
}
/** O que vale agora. Vai também na base, para a tela saber que os textos mudaram. */
export const termosDeAgora = (area) => ({ versao: VERSAO_LEGAL, data: LEGAL_DATE, mudancas: LEGAL_CHANGES[area] });
export async function verTermos({ conta, area }) {
  const aceites = await aceitesDe(conta.id);
  return { versao: VERSAO_LEGAL, data: LEGAL_DATE, aceite: aceites[0]?.versao ?? "", falta: !aceites.some((a) => a.versao === VERSAO_LEGAL), aceites, textos: legalFor(area), mudancas: LEGAL_CHANGES[area] };
}
/** Aceitar de novo a mesma versão não muda a data do primeiro aceite. */
export async function aceitar(q) {
  exigirResponsavel(q, "O novo aceite é de quem responde pela conta.");
  await Aceite.bulkCreate([{ contaId: q.conta.id, versao: VERSAO_LEGAL, documentos: DOCUMENTOS_LEGAIS[q.conta.tipo], ip: q.ip }], { ignoreDuplicates: true });
  return verTermos(q);
}
