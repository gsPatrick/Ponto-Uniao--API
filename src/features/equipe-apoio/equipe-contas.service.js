/** Desativar e reativar. As sessões continuam: a pessoa entra só para ver o motivo, levar os dados e pedir revisão. */
import { QueryTypes } from "sequelize";
import { Auditoria, Autonomo, Conta, Empresa, Gestor, Pedido, sequelize } from "../../models/index.js";
import { naoExiste, naoPermitido } from "../../utils/app-error.js";
import { contem, palavras, semAcentoSql } from "../../utils/busca.js";
import { reais } from "../../utils/horas.js";
import { log } from "../../utils/log.js";
import { fotosParaEquipe } from "../fotos/foto-endereco.service.js";
import { ESTADOS } from "./contas-estado.js";
import { cidadesDe } from "./ficha-mais.service.js";
import { emPartes } from "../../utils/paginar.js";
import { agora } from "../../utils/relogio.js";
import { avisar } from "../avisos/avisar.service.js";
import { guardarBloqueio, voltarAoBloqueio } from "../faturas/bloqueio-guardado.service.js";
import { textoBloqueio } from "../faturas/bloqueio-texto.service.js";
import { marcar } from "../suporte/pedidos.service.js";
import { escrever } from "./equipe-pedidos.service.js";
import { tentarEmail } from "../emails/emails.service.js";
import { sairDasTurmas } from "../turmas/turmas-sair.service.js";

/** `missoesMarcadas`: o que fica em aberto se a conta parar. Quem decide precisa ver. `origem`: quem bloqueou a empresa, "divida" ou "equipe". */
const LISTA = {
  autonomo: { mais: `(SELECT count(*)::int FROM participacoes p WHERE p.conta_id = x.id AND p.situacao = 'finalizada') AS "missoesFeitas"`, origem: "NULL", cep: "n.cep", suspensa: "(SELECT max(s.fim_em) FROM suspensoes s WHERE s.conta_id = x.id AND s.encerrada_em IS NULL AND s.fim_em > :agora)", de: "FROM contas x JOIN autonomos n ON n.conta_id = x.id WHERE x.tipo = 'autonomo' AND x.excluida_em IS NULL", nome: "n.nome", pedido: "x.exclusao_pedida_em", missoes: "SELECT count(*)::int FROM participacoes p JOIN missoes m ON m.id = p.missao_id WHERE p.conta_id = x.id AND p.situacao IN ('reservada','confirmada','presente') AND m.cancelada_em IS NULL" },
  empresa: { mais: `x.modo, (SELECT count(*)::int FROM unidades u WHERE u.empresa_id = x.id AND u.removida_em IS NULL) AS unidades, (SELECT coalesce(sum(v.centavos), 0) FROM movimentos v JOIN unidades u ON u.id = v.unidade_id WHERE u.empresa_id = x.id)::bigint AS saldo`, cep: "(SELECT u.cep FROM unidades u WHERE u.empresa_id = x.id AND u.cep <> '' ORDER BY u.removida_em IS NOT NULL, u.criado_em LIMIT 1)", suspensa: "NULL", origem: "CASE WHEN x.situacao = 'bloqueada' THEN coalesce(x.bloqueio_origem, 'equipe') END", de: "FROM empresas x WHERE true", nome: "x.nome", pedido: "x.encerramento_pedido_em", missoes: "SELECT count(*)::int FROM missoes m WHERE m.empresa_id = x.id AND m.cancelada_em IS NULL AND m.fim_em > :agora" },
};
/** Cada palavra precisa aparecer no nome, no e-mail ou na cidade. Sem acento e sem maiúscula, como na tela. */
const NA_CIDADE = (cep, p) => `EXISTS (SELECT 1 FROM posicoes_cep c WHERE c.cep = regexp_replace(${cep}, '\\D', '', 'g') AND ${semAcentoSql("c.cidade || ', ' || c.uf")} LIKE :${p})`;
const buscar = (l, busca, valores) => palavras(busca).map((p, i) => { valores[`p${i}`] = contem(p); return `AND (${semAcentoSql(l.nome)} LIKE :p${i} OR lower(x.email) LIKE :p${i} OR ${NA_CIDADE(l.cep, `p${i}`)})`; }).join(" ");
/** Quem pediu para sair vem primeiro, do pedido mais antigo; depois, pelo nome. `saldo` só na empresa que paga com saldo. `estado`: um dos de contas-estado.js. `totais` conta todos eles, com a mesma busca e sem o estado escolhido. */
export async function listarContas({ area, estado, situacao, origem, busca, limite, cursor }) {
  const l = LISTA[area], estados = ESTADOS[area];
  if (estado && !estados[estado]) return { ...emPartes([], 0, { limite, cursor }), totais: null };
  const valores = { situacao, origem, limite, cursor, agora: agora() };
  const base = `${l.de} ${situacao ? "AND x.situacao = :situacao" : ""} ${origem ? `AND ${l.origem} = :origem` : ""} ${buscar(l, busca, valores)}`, onde = `${base} ${estado ? `AND ${estados[estado]}` : ""}`;
  const consultar = (sql) => sequelize.query(sql, { replacements: valores, type: QueryTypes.SELECT });
  const [linhas, [{ total }], [totais]] = await Promise.all([
    consultar(`SELECT x.id, ${l.nome} AS nome, x.email, x.situacao, x.motivo, ${l.origem} AS origem, ${l.pedido} AS "saidaPedidaEm", x.criado_em AS "criadoEm", (${l.missoes}) AS "missoesMarcadas", ${estados.verificacao} AS "emVerificacao", ${l.suspensa} AS "suspensaAte", ${l.cep} AS cep, ${l.mais} ${onde} ORDER BY CASE WHEN ${estados.saindo} THEN ${l.pedido} END NULLS LAST, ${l.nome}, x.id LIMIT :limite OFFSET :cursor`),
    consultar(`SELECT count(*)::int AS total ${onde}`),
    consultar(`SELECT count(*)::int AS todas, ${Object.entries(estados).map(([k, sql]) => `count(*) FILTER (WHERE ${sql})::int AS ${k}`).join(", ")} ${base}`),
  ]);
  const [cidade, fotos] = await Promise.all([cidadesDe(linhas.map((i) => i.cep)), area === "autonomo" ? fotosParaEquipe(linhas.map((i) => i.id)) : new Map()]);
  return { ...emPartes(linhas.map(({ cep, ...i }) => ({ ...i, ...(area === "empresa" && { saldo: i.modo === "saldo" ? reais(i.saldo) : null }), cidade: cidade(cep), foto: fotos.get(i.id) ?? "" })), total, { limite, cursor }), totais };
}
/** O mesmo nome no aviso e no e-mail. */
const MODELO = {
  desativada: "conta-desativada", ativa: "conta-voltou",
};
/** Muda dentro da transação de quem chama. Devolve o e-mail a enviar depois e como a conta ficou. Empresa que parou bloqueada volta bloqueada. */
async function aplicar(equipe, area, id, { situacao, motivo: escrito = "" }, ip, transaction) {
  // Ao reativar, o motivo é só da equipe: fica na auditoria, e a conta fica sem motivo.
  const motivo = situacao === "ativa" ? "" : escrito;
  // A pessoa antes da conta: é a fila da reserva e da inscrição em turma, que não podem passar no meio.
  if (area === "autonomo") await Autonomo.findByPk(id, { attributes: ["contaId"], lock: true, transaction });
  const alvo = area === "empresa" ? await Empresa.findByPk(id, { lock: transaction.LOCK.NO_KEY_UPDATE, transaction }) : await Conta.findOne({ where: { id, tipo: "autonomo", excluidaEm: null }, lock: true, transaction });
  if (!alvo) throw naoExiste("Não encontramos esta conta.");
  const de = alvo.situacao;
  if (de === "encerrada") throw naoPermitido("encerrada", "Esta empresa foi encerrada.");
  if ((situacao === "ativa") !== (de === "desativada")) throw naoPermitido("ja-esta", situacao === "ativa" ? "Esta conta não está desativada." : "Esta conta já está desativada.");
  const empresa = area === "empresa", divida = de === "desativada" && alvo.bloqueioOrigem === "divida";
  const novo = !empresa ? { situacao, motivo } : situacao === "ativa" ? await voltarAoBloqueio(alvo, transaction) : { situacao, motivo, ...guardarBloqueio(alvo) };
  await alvo.update(novo, { transaction });
  const presa = situacao === "ativa" && alvo.situacao === "bloqueada", aviso = presa ? (await textoBloqueio(alvo, transaction)).texto : "";
  await Auditoria.create({ contaId: equipe.id, acao: situacao === "ativa" ? "conta.reativar" : "conta.desativar", alvo: id, detalhe: { area, de, motivo: escrito, ...(presa && { voltou: "bloqueada", origem: alvo.bloqueioOrigem, motivoDoBloqueio: alvo.motivo }), ...(divida && !presa && { dividaPaga: true }) }, ip }, { transaction });
  // Reativada depois de pedir para sair: não volta a ser usada, a exclusão continua.
  const modelo = situacao === "ativa" && alvo.exclusaoPedidaEm ? "conta-exclusao-segue" : presa ? "conta-voltou-bloqueada" : MODELO[situacao];
  await avisar({ ...(area === "empresa" ? { empresa: id, permissao: "conta" } : { conta: id }), modelo, dados: { explicacao: aviso } }, transaction);
  if (area === "autonomo" && situacao === "desativada") await sairDasTurmas(id, { motivo: "conta-desativada", por: equipe.id }, ip, transaction);
  return { para: alvo.email, modelo, area, ficou: { situacao: alvo.situacao, motivo: alvo.motivo, ...(empresa && { origem: presa ? alvo.bloqueioOrigem : null, voltouBloqueada: presa, avisoDoBloqueio: aviso }) } };
}
const mandar = ({ para, modelo, area }) => tentarEmail(para, modelo, { area });
export async function mudarConta(equipe, area, id, dados, ip) {
  const feito = await sequelize.transaction((transaction) => aplicar(equipe, area, id, dados, ip, transaction));
  await mandar(feito);
  return { id, area, ...feito.ficou };
}
/** Aceitar reativa a conta e encerra o pedido; negar responde e deixa a conversa aberta. */
export async function decidirRevisao(equipe, pedidoId, { aceita, resposta, encerrar = false }, ip) {
  const email = await sequelize.transaction(async (transaction) => {
    const p = await Pedido.findOne({ where: { id: pedidoId, grupo: "conta", tipo: "revisao", apagadoEm: null }, lock: true, transaction });
    if (!p) throw naoExiste("Não encontramos esta revisão.");
    if (p.situacao === "encerrado") throw naoPermitido("ja-decidido", "Esta revisão já foi encerrada.");
    await escrever(equipe, p, resposta, transaction);
    await marcar(p, aceita || encerrar ? "encerrado" : "respondido", transaction);
    await Auditoria.create({ contaId: equipe.id, acao: aceita ? "revisao.aceitar" : "revisao.negar", alvo: p.contaId, detalhe: { pedido: p.id }, ip }, { transaction });
    const g = await Gestor.findOne({ where: { contaId: p.contaId }, transaction });
    if (aceita) return aplicar(equipe, g ? "empresa" : "autonomo", g ? g.empresaId : p.contaId, { situacao: "ativa" }, ip, transaction);
    await avisar({ conta: p.contaId, modelo: "revisao-negada" }, transaction);
    const { email: para } = await Conta.findByPk(p.contaId, { attributes: ["email"], transaction });
    return { para, modelo: "revisao-respondida", area: g ? "empresa" : "autonomo" };
  });
  await mandar(email);
  return { id: pedidoId, aceita, ...(email.ficou && { conta: { area: email.area, ...email.ficou } }) };
}
