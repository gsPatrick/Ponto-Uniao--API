/** A ficha de uma pessoa ou de uma empresa, para decidir sem abrir cinco telas. Abrir fica na auditoria. */
import { QueryTypes } from "sequelize";
import { Auditoria, Autonomo, Conta, Empresa, sequelize } from "../../models/index.js";
import { naoExiste } from "../../utils/app-error.js";
import { reais } from "../../utils/horas.js";
import { agora } from "../../utils/relogio.js";
import { diaEm } from "../../utils/tempo.js";
import { contaEmVerificacao, empresaEmVerificacao } from "../alertas/alertas.service.js";
import { cursosDaPessoa } from "../cursos/liberar.service.js";
import { verChave } from "../ganhos/chave-pix.service.js";
import { textoBloqueio } from "../faturas/bloqueio-texto.service.js";
import { saldos } from "../saldo/saldo-lista.service.js";
import { maisDaEmpresa, maisDaPessoa } from "./ficha-mais.service.js";
import { alertaDaConta } from "../pagamentos/chave-alerta.service.js";
import { suspensaoAtiva } from "../suspensao/suspensao.service.js";

const consultar = async (sql, replacements) => (await sequelize.query(sql, { replacements, type: QueryTypes.SELECT }))[0];
async function pessoa(id) {
  const conta = await Conta.findOne({ where: { id, tipo: "autonomo", excluidaEm: null } }), a = conta && await Autonomo.findByPk(id);
  if (!a) throw naoExiste("Não encontramos esta conta.");
  const [mais, s, alerta, emVerificacao, cursos, n] = await Promise.all([maisDaPessoa(conta, a), suspensaoAtiva(id), alertaDaConta(id), contaEmVerificacao(id), cursosDaPessoa(id), consultar(`SELECT
    (SELECT count(*) FROM participacoes WHERE conta_id = :id AND situacao = 'finalizada')::int AS feitas, (SELECT count(*) FROM participacoes WHERE conta_id = :id AND situacao = 'falta')::int AS faltas,
    (SELECT count(*) FROM participacoes p JOIN missoes m ON m.id = p.missao_id WHERE p.conta_id = :id AND p.situacao IN ('reservada','confirmada','presente') AND m.cancelada_em IS NULL)::int AS marcadas,
    (SELECT count(*) FROM alertas WHERE conta_id = :id AND situacao = 'aberto')::int AS alertas, (SELECT count(*) FROM pedidos WHERE conta_id = :id AND apagado_em IS NULL AND situacao IN ('enviado','atendimento'))::int AS pedidos,
    (SELECT coalesce(sum(centavos), 0) FROM ganhos WHERE conta_id = :id AND repasse_id IS NULL)::bigint AS livres, (SELECT coalesce(sum(centavos), 0) FROM repasses WHERE conta_id = :id AND situacao = 'enviando')::bigint AS na_fila`, { id })]);
  return {
    id, area: "autonomo", nome: a.nome, email: conta.email, celular: conta.celular, situacao: conta.situacao, motivo: conta.motivo, saidaPedidaEm: conta.exclusaoPedidaEm, criadoEm: conta.criadoEm,
    pix: a.pixCifrado ? { ...verChave(a), alerta } : null, podeTrocarChave: conta.situacao === "desativada", emVerificacao, suspensao: s ? { ate: s.fimEm, motivo: s.motivo } : null,
    camisetaEm: a.camisetaEm, cursos, missoesFeitas: n.feitas, faltas: n.faltas, missoesMarcadas: n.marcadas, alertasAbertos: n.alertas, pedidosAbertos: n.pedidos, aReceber: reais(n.livres), naFila: reais(n.na_fila), ...mais,
  };
}
async function empresa(id) {
  const e = await Empresa.findByPk(id);
  if (!e) throw naoExiste("Não encontramos esta conta.");
  const bloqueada = e.situacao === "bloqueada";
  const [unidades, aviso, emVerificacao, n] = await Promise.all([saldos({ empresaId: id }), bloqueada ? textoBloqueio(e) : null, empresaEmVerificacao(id), consultar(`SELECT (SELECT count(*) FROM alertas WHERE empresa_id = :id AND situacao = 'aberto')::int AS alertas,
    (SELECT count(*) FROM missoes WHERE empresa_id = :id AND cancelada_em IS NULL AND fim_em > :agora)::int AS marcadas, (SELECT nome FROM gestores WHERE empresa_id = :id AND papel = 'dono' AND removido_em IS NULL ORDER BY aceito_em NULLS LAST LIMIT 1) AS responsavel,
    (SELECT count(*) FROM faturas WHERE empresa_id = :id AND situacao = 'aberta' AND vencimento < :hoje)::int AS vencidas, (SELECT coalesce(sum(total_centavos), 0) FROM faturas WHERE empresa_id = :id AND situacao = 'aberta' AND vencimento < :hoje)::bigint AS vencido`, { id, agora: agora(), hoje: diaEm(agora()) })]);
  return {
    id, area: "empresa", nome: e.nome, razao: e.razao, cnpj: e.cnpj, email: e.email, telefone: e.telefone, responsavel: n.responsavel ?? "", modo: e.modo, situacao: e.situacao, motivo: e.motivo, saidaPedidaEm: e.encerramentoPedidoEm, criadoEm: e.criadoEm,
    origem: bloqueada ? e.bloqueioOrigem ?? "equipe" : null, avisoDoBloqueio: aviso?.texto ?? "", emVerificacao, alertasAbertos: n.alertas, bloqueioGuardado: e.situacao === "desativada" && e.bloqueioOrigem ? { origem: e.bloqueioOrigem, motivo: e.bloqueioMotivo } : null, missoesMarcadas: n.marcadas, faturasVencidas: { quantas: n.vencidas, total: reais(n.vencido) }, ...await maisDaEmpresa(e, unidades),
  };
}
export async function verConta(equipe, area, id, ip) {
  const ficha = await (area === "empresa" ? empresa(id) : pessoa(id));
  await Auditoria.create({ contaId: equipe.id, acao: "conta.abrir", alvo: id, detalhe: { area }, ip, em: agora() });
  return ficha;
}
