/**
 * Encerrar a empresa inteira. O pedido exige que não haja missão nem horas em aberto. Feito o pedido, ninguém publica mais,
 * a última fatura fecha na hora, e a empresa só some quando não resta nada a pagar nem a devolver.
 * Bloqueada, desativada ou em verificação, ela espera: o CNPJ continua preso a ela.
 */
import { randomUUID } from "node:crypto";
import { Op, QueryTypes } from "sequelize";
import { Arquivo, Auditoria, Cadastro, Cobranca, Conta, Empresa, Gestor, Unidade, sequelize } from "../../models/index.js";
import { conflito, naoExiste, naoPermitido } from "../../utils/app-error.js";
import { cadaUm } from "../../utils/cada-um.js";
import { reais } from "../../utils/horas.js";
import { agora } from "../../utils/relogio.js";
import { guardarDaEmpresa } from "../arquivos/guarda.service.js";
import { empresaComAlerta, empresaEmVerificacao } from "../alertas/alertas.service.js";
import { avisar } from "../avisos/avisar.service.js";
import { NOME } from "../conta-encerrar/apagar-dados.service.js";
import { tentarEmails } from "../emails/emails.service.js";
import { esvaziarConta, senhaDeNinguem, tirarDoDisco } from "../conta-encerrar/esvaziar.service.js";
import { IMPEDEM, pendenciasDaEmpresa } from "../conta-encerrar/pendencias.service.js";
import { exigirSenha } from "../conta/seguranca.service.js";
import { daLogo } from "../fotos/fotos.constants.js";
import { anexosDasContas } from "../suporte/anexos-apagar.service.js";
import { creditosPendentes } from "../faturas/creditos.service.js";
import { textoBloqueio } from "../faturas/bloqueio-texto.service.js";
import { fecharUltima } from "../faturas/fechar-faturas.service.js";
import { lancar, partesDoSaldo } from "../saldo/saldo-lancar.service.js";

const travar = async (id, transaction) => {
  const empresa = await Empresa.findByPk(id, { lock: transaction.LOCK.NO_KEY_UPDATE, transaction });
  if (!empresa || empresa.situacao === "encerrada") throw naoExiste("Não encontramos esta empresa.");
  return empresa;
};
const DESATIVADA = "A conta está desativada. Ela fica inativada até a nossa equipe concluir a análise.";
const VERIFICACAO = "A conta da empresa está em verificação. O encerramento termina quando a nossa equipe concluir.";
const CONFERINDO = "A nossa equipe está conferindo um documento da empresa. O encerramento termina quando ela concluir.";
/** { id, texto } do que segura a empresa, ou null. */
async function naEspera(e, t) {
  if (e.situacao === "bloqueada") return { id: e.situacao, texto: (await textoBloqueio(e, t)).texto };
  if (e.situacao === "desativada") return { id: e.situacao, texto: DESATIVADA };
  if (await empresaEmVerificacao(e.id, t)) return { id: "verificacao", texto: VERIFICACAO };
  return await empresaComAlerta(e.id, t) ? { id: "verificacao", texto: CONFERINDO } : null; // a regra não travou a empresa, mas os documentos continuam guardados
}

/** O que volta para a empresa (saldo e créditos aceitos) e o que ela ainda deve em faturas fechadas. */
async function dinheiroNaSaida(id, transaction) {
  const [l] = await sequelize.query(`SELECT (SELECT coalesce(sum(v.centavos), 0) FROM movimentos v JOIN unidades u ON u.id = v.unidade_id WHERE u.empresa_id = :id)::bigint AS saldo,
    (SELECT coalesce(sum(total_centavos), 0) FROM faturas WHERE empresa_id = :id AND situacao = 'aberta')::bigint AS pagar`, { replacements: { id }, type: QueryTypes.SELECT, transaction });
  const creditos = (await creditosPendentes(id, transaction)).reduce((t, c) => t + c.centavos, 0);
  return { devolver: reais(Math.max(0, l.saldo + creditos)), pagar: reais(l.pagar) };
}
export async function verEncerramento(empresa) {
  const [falta, dinheiro, espera] = await sequelize.transaction(async (t) => [await pendenciasDaEmpresa(empresa.id, t), await dinheiroNaSaida(empresa.id, t), await naEspera(empresa, t)]);
  return {
    situacao: empresa.situacao === "encerrada" ? "encerrada" : empresa.encerramentoPedidoEm ? "pedido" : "nenhum", pedidoEm: empresa.encerramentoPedidoEm,
    pendencias: [...(espera ? [espera] : []), ...falta], podePedir: !falta.some((f) => IMPEDEM.includes(f.id)), ...dinheiro,
  };
}
async function pedir(empresaId, contaId, detalhe, ip) {
  await sequelize.transaction(async (transaction) => {
    const empresa = await travar(empresaId, transaction);
    if (empresa.encerramentoPedidoEm) throw conflito("ja-pedido", "O encerramento já foi pedido.");
    // Quem está publicando agora trava a unidade: esperamos por ele antes de olhar as missões.
    await Unidade.findAll({ where: { empresaId }, order: ["id"], lock: true, transaction });
    const falta = (await pendenciasDaEmpresa(empresaId, transaction)).filter((f) => IMPEDEM.includes(f.id));
    if (falta.length) throw naoPermitido("empresa-com-pendencia", falta.map((f) => f.texto).join(" "), { pendencias: falta });
    await empresa.update({ encerramentoPedidoEm: agora() }, { transaction });
    // Uma recarga paga depois cairia em uma empresa que não existe mais. A que alguém disse ter pago fica, e o encerramento espera a conferência.
    await Cobranca.update({ situacao: "cancelada" }, { where: { empresaId, faturaId: null, situacao: "aberta", informadaEm: null }, transaction });
    await Auditoria.create({ contaId, acao: "empresa.pedir-encerramento", alvo: empresaId, detalhe, ip }, { transaction });
    await avisar({ empresa: empresaId, permissao: "conta", modelo: "empresa-encerrando" }, transaction);
  });
  return tentar(empresaId);
}
export async function pedirComoDono({ conta, empresa }, senha, ip) {
  await exigirSenha(conta, senha);
  return pedir(empresa.id, conta.id, {}, ip);
}
export const pedirComoEquipe = (equipe, id, { motivo }, ip) => pedir(id, equipe.id, { motivo, equipe: true }, ip);

export async function desistir(empresaId, contaId, ip) {
  const empresa = await sequelize.transaction(async (transaction) => {
    const e = await travar(empresaId, transaction);
    if (!e.encerramentoPedidoEm) throw naoPermitido("sem-pedido", "O encerramento não foi pedido.");
    await Auditoria.create({ contaId, acao: "empresa.desistir-encerramento", alvo: empresaId, ip }, { transaction });
    return e.update({ encerramentoPedidoEm: null }, { transaction });
  });
  return verEncerramento(empresa);
}

/** Some tudo o que é das pessoas e do dia a dia. Ficam missões, horas, faturas, contrato e procuração, com razão social e CNPJ. */
async function esvaziarEmpresa(empresa, ninguemSabe, transaction) {
  const { id } = empresa;
  const gestores = await Gestor.findAll({ where: { empresaId: id }, order: ["id"], transaction });
  const contas = await Conta.findAll({ where: { id: gestores.map((g) => g.contaId).filter(Boolean), excluidaEm: null }, order: ["id"], lock: true, transaction });
  const donos = contas.filter((c) => gestores.some((g) => g.contaId === c.id && g.papel === "dono" && !g.removidoEm)).map((c) => c.email);
  const arquivos = new Set((await Arquivo.findAll({ where: { papel: { [Op.startsWith]: daLogo(id) } }, attributes: ["id"], transaction })).map((a) => a.id));
  for (const conta of contas) for (const a of await esvaziarConta(conta, gestores.find((g) => g.contaId === conta.id), ninguemSabe, transaction)) arquivos.add(a);
  for (const a of await anexosDasContas(gestores.map((g) => g.contaId).filter(Boolean), transaction)) arquivos.add(a);
  await Arquivo.destroy({ where: { id: [...arquivos] }, transaction });
  await guardarDaEmpresa(gestores.map((g) => g.contaId).filter(Boolean), transaction);
  // Convites que ninguém aceitou também têm nome e e-mail.
  for (const g of gestores) if (!g.contaId) await g.update({ nome: NOME, email: `excluido-${g.id}@excluida.invalid`, conviteHash: null, removidoEm: g.removidoEm ?? agora() }, { transaction });
  await Cadastro.update({ cnpj: null }, { where: { contaId: gestores.map((g) => g.contaId).filter(Boolean) }, transaction });
  await Unidade.update({ removidaEm: agora() }, { where: { empresaId: id, removidaEm: null }, transaction });
  for (const tabela of ["modelos", "relacoes", "eventos", "alertas"]) await sequelize.query(`DELETE FROM ${tabela} WHERE empresa_id = :id`, { replacements: { id }, transaction });
  const semDono = `encerrada-${id}@excluida.invalid`;
  await empresa.update({ situacao: "encerrada", motivo: "", encerradaEm: agora(), telefone: "", sobre: "", email: semDono, emailFatura: semDono }, { transaction });
  await Auditoria.create({ acao: "empresa.encerrar", alvo: id, detalhe: { contas: contas.length } }, { transaction });
  return { donos, arquivos: [...arquivos] };
}
/** Fecha a última fatura e, se não resta nada, encerra. Pode rodar quantas vezes for preciso. */
async function tentar(id) {
  await fecharUltima(id);
  const ninguemSabe = await senhaDeNinguem();
  const { empresa, feito } = await sequelize.transaction(async (transaction) => {
    const e = await Empresa.findByPk(id, { lock: transaction.LOCK.NO_KEY_UPDATE, transaction });
    const pronta = e.encerramentoPedidoEm && e.situacao === "ativa" && !(await empresaComAlerta(id, transaction)) && !(await pendenciasDaEmpresa(id, transaction)).length;
    return { empresa: e, feito: pronta && await esvaziarEmpresa(e, ninguemSabe, transaction) };
  });
  if (!feito) return verEncerramento(empresa);
  await tirarDoDisco(feito.arquivos);
  await tentarEmails(feito.donos.map((para) => ({ para, modelo: "empresa-encerrada", dados: { area: "empresa", empresa: empresa.nome } })));
  return { situacao: "encerrada", pedidoEm: empresa.encerramentoPedidoEm, pendencias: [], podePedir: false, devolver: 0, pagar: 0 };
}
/** O botão "Encerrar empresa" do painel: não espera a tarefa. Falta algo, ou outro motivo segura: 422 com o que é. */
export async function concluirComoEquipe(equipe, id, ip) {
  const e = await Empresa.findByPk(id);
  if (!e) throw naoExiste("Não encontramos esta empresa.");
  if (e.situacao === "encerrada") return verEncerramento(e);
  if (!e.encerramentoPedidoEm) throw naoPermitido("sem-pedido", "Esta empresa não pediu para encerrar.");
  const r = await tentar(id);
  if (r.situacao !== "encerrada") throw naoPermitido("empresa-com-pendencia", r.pendencias.map((p) => p.texto).join(" ") || "Ainda falta resolver alguma coisa. Abra a ficha de novo.", { pendencias: r.pendencias });
  await Auditoria.create({ contaId: equipe.id, acao: "empresa.concluir-encerramento", alvo: id, ip, em: agora() });
  return r;
}
export async function terminarEncerramentos() {
  const lista = await sequelize.query("SELECT id FROM empresas WHERE encerramento_pedido_em IS NOT NULL AND situacao = 'ativa' ORDER BY encerramento_pedido_em LIMIT 100", { type: QueryTypes.SELECT });
  return cadaUm(lista, ({ id }) => tentar(id), { juntos: 1 });
}
/** A equipe já mandou o dinheiro de volta e registra aqui. O valor precisa bater com o saldo mais os créditos, para nada mudar no meio. */
export async function registrarDevolucao(equipe, id, { valor, comprovante }, ip) {
  await sequelize.transaction(async (transaction) => {
    const empresa = await travar(id, transaction);
    if (!empresa.encerramentoPedidoEm) throw naoPermitido("sem-pedido", "Só dá para devolver o saldo de uma empresa que pediu para encerrar.");
    for (const c of await creditosPendentes(id, transaction)) await lancar({ unidadeId: c.unidade, tipo: "estorno", centavos: c.centavos, texto: "Contestação aceita", missaoId: c.missao, chave: `contestacao:${c.id}` }, transaction);
    const saldos = [];
    for (const u of await Unidade.findAll({ where: { empresaId: id }, order: ["id"], lock: true, transaction })) for (const [modo, s] of Object.entries(await partesDoSaldo(u.id, transaction))) saldos.push([u.id, s, modo]);
    const total = saldos.reduce((t, [, s]) => t + s, 0);
    if (total <= 0) throw naoPermitido("sem-saldo", "Esta empresa não tem saldo para devolver.");
    if (total !== Math.round(valor * 100)) throw conflito("valor-diferente", `O saldo a devolver é ${reais(total).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}.`, { campo: "valor" });
    for (const [unidadeId, s, modo] of saldos) await lancar({ unidadeId, modo, tipo: "devolucao", centavos: -s, texto: "Saldo devolvido", detalhe: comprovante, chave: `devolucao:${unidadeId}:${randomUUID()}`, podeFaltar: true }, transaction);
    await Auditoria.create({ contaId: equipe.id, acao: "empresa.devolver-saldo", alvo: id, detalhe: { centavos: total, comprovante }, ip }, { transaction });
  });
  return tentar(id);
}
