import { Op } from "sequelize";
import { LEGAL_DATE, legalFor, mudancasDepoisDe } from "../../config/conteudo/legal-meta.js";
import { DOCUMENTOS_LEGAIS, VERSAO_LEGAL } from "../../config/regras.js";
import { frasesDe } from "../../config/conteudo/regras-em-texto.js";
import { preencher } from "../../config/regras-texto/frases.js";
import { regrasDe } from "../../config/regras-versoes.js";
import { Aceite, Gestor, RegraVersao } from "../../models/index.js";
import { carregarRegras } from "../../models/RegraVersao.js";
import { naoExiste } from "../../utils/app-error.js";
import { diaEm } from "../../utils/tempo.js";
import { conteudoAtual } from "../conteudo/conteudo-atual.service.js";
import { conteudoDe } from "../conteudo/conteudos-ler.service.js";
import { exigirResponsavel } from "../suporte/quem.service.js";

/** Do mais novo para o mais antigo. Na empresa, vale o aceite de qualquer Responsável, com o nome de quem aceitou. */
export async function aceitesDe(contaId) {
  const g = await Gestor.findOne({ where: { contaId } });
  const donos = g ? await Gestor.findAll({ where: { empresaId: g.empresaId, papel: "dono" }, attributes: ["contaId", "nome"] }) : [];
  const nomes = new Map(donos.map((d) => [d.contaId, d.nome]));
  const lista = await Aceite.findAll({ where: { contaId: g ? [...nomes.keys()].filter(Boolean) : contaId }, order: [["criadoEm", "DESC"], ["id", "ASC"]] });
  return lista.map((a) => ({ id: a.id, versao: a.versao, em: diaEm(a.criadoEm), ...(g && { quem: nomes.get(a.contaId) }) }));
}
/** O que vale agora. Vai também na base, para a tela saber que os textos mudaram. `mudancas`: só o que veio depois da versão aceita. */
export const termosDeAgora = (area, aceita = "") => ({ versao: VERSAO_LEGAL, data: LEGAL_DATE, mudancas: mudancasDepoisDe(area, aceita) });
export async function verTermos({ conta, area }) {
  const aceites = await aceitesDe(conta.id);
  const aceite = aceites[0]?.versao ?? "";
  return { ...termosDeAgora(area, aceite), aceite, falta: !aceites.some((a) => a.versao === VERSAO_LEGAL), aceites, textos: legalFor(area) };
}
/**
 * O texto como estava no dia do aceite: o conteúdo, a empresa e as regras daquele momento. Só o contato é o de agora, porque contato velho não ajuda ninguém.
 * Na empresa, vale o aceite de qualquer Responsável.
 */
export async function textoAceito({ conta, area }, id) {
  const meu = (await aceitesDe(conta.id)).find((a) => a.id === id), a = meu && await Aceite.findByPk(id);
  if (!a) throw naoExiste("Não encontramos este aceite.");
  const regra = await RegraVersao.max("versao", { where: { em: { [Op.lte]: a.criadoEm } } }) ?? 1;
  await carregarRegras([regra]);
  const [legal, empresa, privacidade, { contatos }] = await Promise.all([...["legal", "empresa", "privacidade"].map((chave) => conteudoDe(chave, a.conteudoVersao)), conteudoAtual()]);
  const frases = frasesDe(regrasDe(regra), undefined, { contatos, empresa, privacidade });
  // A versão 0.1 é de antes do histórico: o texto dela não foi guardado.
  return { ...meu, exato: a.versao.split(/[-.]/).slice(0, 2).join(".") === legal.versao, textos: legalFor(area).map(({ href, name }) => ({ id: href.slice(1), name, ...preencher(legal.textos[href.slice(1)], frases) })) };
}
/** Aceitar de novo a mesma versão não muda a data do primeiro aceite. */
export async function aceitar(q) {
  exigirResponsavel(q, "O novo aceite é de quem responde pela conta.");
  await Aceite.bulkCreate([{ contaId: q.conta.id, versao: VERSAO_LEGAL, documentos: DOCUMENTOS_LEGAIS[q.conta.tipo], ip: q.ip }], { ignoreDuplicates: true });
  return verTermos(q);
}
