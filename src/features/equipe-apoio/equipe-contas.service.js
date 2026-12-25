/** Desativar e reativar. As sessões continuam: a pessoa entra só para ver o motivo, levar os dados e pedir revisão. */
import { QueryTypes } from "sequelize";
import { Auditoria, Autonomo, Conta, Empresa, Gestor, Pedido, sequelize } from "../../models/index.js";
import { naoExiste, naoPermitido } from "../../utils/app-error.js";
import { log } from "../../utils/log.js";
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
  autonomo: { origem: "NULL", de: "FROM contas x JOIN autonomos n ON n.conta_id = x.id WHERE x.tipo = 'autonomo' AND x.excluida_em IS NULL", nome: "n.nome", pedido: "x.exclusao_pedida_em", missoes: "SELECT count(*)::int FROM participacoes p JOIN missoes m ON m.id = p.missao_id WHERE p.conta_id = x.id AND p.situacao IN ('reservada','confirmada','presente') AND m.cancelada_em IS NULL" },
  empresa: { origem: "CASE WHEN x.situacao = 'bloqueada' THEN coalesce(x.bloqueio_origem, 'equipe') END", de: "FROM empresas x WHERE true", nome: "x.nome", pedido: "x.encerramento_pedido_em", missoes: "SELECT count(*)::int FROM missoes m WHERE m.empresa_id = x.id AND m.cancelada_em IS NULL AND m.fim_em > :agora" },
};
const escapar = (v) => `%${v.replace(/[\\%_]/g, "\\$&")}%`;
export async function listarContas({ area, situacao, origem, busca, limite, cursor }) {
  const l = LISTA[area];
  const onde = `${l.de} ${situacao ? "AND x.situacao = :situacao" : ""} ${origem ? `AND ${l.origem} = :origem` : ""} ${busca ? `AND (${l.nome} ILIKE :busca OR x.email ILIKE :busca)` : ""}`;
  const consultar = (sql) => sequelize.query(sql, { replacements: { situacao, origem, busca: busca && escapar(busca), limite, cursor, agora: agora() }, type: QueryTypes.SELECT });
  const [itens, [{ total }]] = await Promise.all([
    consultar(`SELECT x.id, ${l.nome} AS nome, x.email, x.situacao, x.motivo, ${l.origem} AS origem, ${l.pedido} AS "saidaPedidaEm", x.criado_em AS "criadoEm", (${l.missoes}) AS "missoesMarcadas" ${onde} ORDER BY ${l.nome}, x.id LIMIT :limite OFFSET :cursor`),
    consultar(`SELECT count(*)::int AS total ${onde}`),
  ]);
  return emPartes(itens, total, { limite, cursor });
}
const TEXTO = {
  desativada: ["Sua conta foi desativada", "Entre no Ponto União para ver o motivo e pedir revisão.", "conta-desativada"],
  ativa: ["Sua conta voltou", "Você já pode usar o Ponto União de novo.", "conta-voltou"],
};
/** Muda dentro da transação de quem chama. Devolve o e-mail a enviar depois e como a conta ficou. Empresa que parou bloqueada volta bloqueada. */
async function aplicar(equipe, area, id, { situacao, motivo = "" }, ip, transaction) {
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
  await Auditoria.create({ contaId: equipe.id, acao: situacao === "ativa" ? "conta.reativar" : "conta.desativar", alvo: id, detalhe: { area, de, motivo, ...(presa && { voltou: "bloqueada", origem: alvo.bloqueioOrigem, motivoDoBloqueio: alvo.motivo }), ...(divida && !presa && { dividaPaga: true }) }, ip }, { transaction });
  // Reativada depois de pedir para sair: não volta a ser usada, a exclusão continua.
  const [titulo, texto, modelo] = situacao === "ativa" && alvo.exclusaoPedidaEm ? ["Sua conta vai ser excluída", "A análise terminou, e o seu pedido de exclusão vai ser concluído.", "conta-exclusao-segue"] : presa ? ["Sua conta voltou, mas não pode publicar", aviso, "conta-voltou-bloqueada"] : TEXTO[situacao];
  await avisar({ ...(area === "empresa" ? { empresa: id, permissao: "conta" } : { conta: id }), tipo: "evento", titulo, texto }, transaction);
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
export async function decidirRevisao(equipe, pedidoId, { aceita, resposta }, ip) {
  const email = await sequelize.transaction(async (transaction) => {
    const p = await Pedido.findOne({ where: { id: pedidoId, grupo: "conta", tipo: "revisao", apagadoEm: null }, lock: true, transaction });
    if (!p) throw naoExiste("Não encontramos esta revisão.");
    if (p.situacao === "encerrado") throw naoPermitido("ja-decidido", "Esta revisão já foi encerrada.");
    await escrever(equipe, p, resposta, transaction);
    await marcar(p, aceita ? "encerrado" : "respondido", transaction);
    await Auditoria.create({ contaId: equipe.id, acao: aceita ? "revisao.aceitar" : "revisao.negar", alvo: p.contaId, detalhe: { pedido: p.id }, ip }, { transaction });
    const g = await Gestor.findOne({ where: { contaId: p.contaId }, transaction });
    if (aceita) return aplicar(equipe, g ? "empresa" : "autonomo", g ? g.empresaId : p.contaId, { situacao: "ativa" }, ip, transaction);
    await avisar({ conta: p.contaId, tipo: "evento", titulo: "Sua revisão foi respondida", texto: "Abra a conversa em Ajuda." }, transaction);
    const { email: para } = await Conta.findByPk(p.contaId, { attributes: ["email"], transaction });
    return { para, modelo: "revisao-respondida", area: g ? "empresa" : "autonomo" };
  });
  await mandar(email);
  return { id: pedidoId, aceita, ...(email.ficou && { conta: { area: email.area, ...email.ficou } }) };
}
