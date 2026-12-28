import { Op, QueryTypes } from "sequelize";
import { Auditoria, Cadastro, Conta, sequelize } from "../../models/index.js";
import { invalido, naoExiste, naoPermitido } from "../../utils/app-error.js";
import { combina, contem, palavras, semAcentoSql } from "../../utils/busca.js";
import { decifrarTexto } from "../../utils/cripto.js";
import { verCnpj, verCpf } from "../../utils/documentos.js";
import { log } from "../../utils/log.js";
import { agora } from "../../utils/relogio.js";
import { arquivosDe, ver as verArquivo } from "../arquivos/arquivos.service.js";
import { ETAPAS } from "../cadastro/cadastro.constants.js";
import { papeisDe } from "../cadastro/cadastro.service.js";
import { comEnvio, documentosDoCadastro } from "../documentos/exigencia.service.js";
import { cidadesDe } from "../equipe-apoio/ficha-mais.service.js";
import { fotosParaEquipe } from "../fotos/foto-endereco.service.js";
import { regrasDaReserva } from "../participacao/regras-da-reserva.service.js";
import { regrasAgora } from "../regras/regras.service.js";
import { primeiroNome } from "../../utils/nome.js";
import { tentarEmail } from "../emails/emails.service.js";

const comConta = { model: Conta, as: "conta", attributes: ["id", "email", "cpfCifrado"] };

/** `decididos`: a aba da tela. Aprovado e já em uso, aprovado e ainda não entrou, ou não aprovado sem pedido de revisão. */
const NA_LISTA = { revisao: { status: "recusado", revisao: true }, decididos: { [Op.or]: [{ status: ["aprovado", "concluido"] }, { status: "recusado", revisao: false }] } };
/** Depois de concluído, o rascunho some: nome, cidade e funções vêm da conta. Map conta → { nome, cep, funcoes, empresa, procurador }. */
const consultar = (sql, replacements) => sequelize.query(sql, { replacements, type: QueryTypes.SELECT });
const CONTAS = `SELECT c.id, coalesce(e.nome, a.nome, '') AS nome, coalesce(a.cep, (SELECT u.cep FROM unidades u WHERE u.empresa_id = e.id ORDER BY u.criado_em LIMIT 1), '') AS cep, c.preferencias->'funcoes' AS funcoes, e.id AS empresa, coalesce(e.procuracao, false) AS procurador
  FROM contas c LEFT JOIN autonomos a ON a.conta_id = c.id LEFT JOIN gestores g ON g.conta_id = c.id LEFT JOIN empresas e ON e.id = g.empresa_id`;
/** O rascunho é cifrado: o banco não procura nele. Quem já entrou é procurado pelo nome da conta. */
async function comNome(where, busca) {
  const abertos = await Cadastro.findAll({ where: { [Op.and]: [where, { status: { [Op.ne]: "concluido" } }] }, attributes: ["contaId", "dadosCifrados"] }), ps = palavras(busca);
  const prontos = await consultar(`${CONTAS} JOIN cadastros k ON k.conta_id = c.id AND k.status = 'concluido' WHERE ${ps.map((_, i) => `${semAcentoSql("coalesce(e.nome, a.nome)")} LIKE :p${i}`).join(" AND ")}`, Object.fromEntries(ps.map((p, i) => [`p${i}`, contem(p)])));
  return { [Op.and]: [where, { contaId: [...abertos.filter((c) => combina(c.dados.nome ?? "", busca)).map((c) => c.contaId), ...prontos.map((l) => l.id)] }] };
}
/** `docs`: [papel, nome] de cada arquivo que chegou; é o que se escolhe em "Pedir correção". `proximo`: a página seguinte. */
export async function listarCadastros({ situacao, busca = "", limite, pagina }) {
  const base = NA_LISTA[situacao] ?? { status: situacao }, where = palavras(busca).length ? await comNome(base, busca) : base;
  const { rows, count } = await Cadastro.findAndCountAll({ where, include: comConta, order: [situacao === "decididos" ? ["decididoEm", "DESC NULLS LAST"] : ["enviadoEm", "ASC"], ["contaId", "ASC"]], limit: limite, offset: (pagina - 1) * limite });
  const ids = rows.map((c) => c.contaId), prontos = rows.filter((c) => c.status === "concluido").map((c) => c.contaId);
  const [contas, arquivos, fotos] = await Promise.all([prontos.length ? consultar(`${CONTAS} WHERE c.id IN (:prontos)`, { prontos }) : [], ids.length ? consultar("SELECT conta_id, papel FROM arquivos WHERE conta_id IN (:ids) AND situacao = 'pronto'", { ids }) : [], fotosParaEquipe(ids)]);
  const conta = new Map(contas.map((l) => [l.id, l])), cidade = await cidadesDe(contas.map((l) => l.cep));
  const itens = await Promise.all(rows.map(async (c) => {
    const d = c.dados, k = conta.get(c.contaId), procurador = k ? k.procurador : d.vinculo === "procurador", tem = new Set(arquivos.filter((a) => a.conta_id === c.contaId).map((a) => a.papel));
    const pedidos = await documentosDoCadastro({ tipo: c.tipo, conteudoVersao: c.conteudoVersao, dados: { vinculo: procurador ? "procurador" : "" } });
    return {
      id: c.contaId, tipo: c.tipo, status: c.status, revisao: c.revisao, nome: k?.nome || d.nome || "", email: c.conta.email, enviadoEm: c.enviadoEm, decididoEm: c.decididoEm, motivo: c.motivo, corrigir: c.corrigir, motivos: c.motivos, procurador, empresa: k?.empresa ?? null, foto: fotos.get(c.contaId) ?? "",
      cidade: k ? cidade(k.cep) : [d.cidade, d.uf].filter(Boolean).join(", "), funcoes: c.tipo === "autonomo" ? (k ? k.funcoes : d.funcoes) ?? [] : [], docs: pedidos.flatMap((doc) => doc.papeis.filter((p) => tem.has(p)).map((p) => [p, doc.papeis.length > 1 ? `${doc.nome}, ${p}` : doc.nome])),
    };
  }));
  return { total: count, proximo: pagina * limite < count ? String(pagina + 1) : null, itens };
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
    if (linha.status !== "analise" && !(linha.status === "recusado" && linha.revisao)) throw naoPermitido("ja-decidido", "Este cadastro já foi respondido ou está com a pessoa para corrigir.");
    const cabe = [...await papeisDe(linha, transaction), ...ETAPAS[linha.tipo]];
    if (corrigir.some((p) => !cabe.includes(p))) throw invalido("dado-invalido", "Este item não faz parte deste cadastro.", { campo: "corrigir" });
    if (Object.keys(motivos).some((p) => !corrigir.includes(p))) throw invalido("dado-invalido", "Há um motivo para algo que não foi pedido.", { campo: "motivos" });
    await linha.update({ status, motivo, corrigir, motivos, revisao: false, decididoEm: agora(), decididoPor: equipe.id }, { transaction });
    await Auditoria.create({ contaId: equipe.id, acao: `cadastro.${decisao}`, alvo: id, detalhe: { motivo, corrigir, motivos }, ip }, { transaction });
    return linha;
  });
  const { email } = await Conta.findByPk(id, { attributes: ["email"] });
  await tentarEmail(email, MODELO[status], { area: c.tipo, nome: primeiroNome(c.dados.respNome ?? c.dados.nome), motivoTexto: motivo, camiseta: status === "aprovado" && c.tipo === "autonomo" && regrasDaReserva((await regrasAgora()).valores).SHIRT_REQUIRED });
  return { id, status: c.status };
}
