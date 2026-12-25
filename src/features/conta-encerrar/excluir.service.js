/**
 * Excluir a conta. Tudo ou nada no banco; os arquivos saem do disco só depois.
 * Quem está suspenso, com a conta desativada, ou enviou um arquivo que a equipe ainda confere (dele ou da empresa) pode pedir, mas a conta só fica inativada: ninguém entra, e o CPF continua preso
 * a ela. Assim a suspensão não some com um cadastro novo. Quando ela termina, a exclusão se completa sozinha.
 */
import { QueryTypes } from "sequelize";
import { Auditoria, Autonomo, Conta, Empresa, Gestor, sequelize } from "../../models/index.js";
import { naoPermitido, semSessao } from "../../utils/app-error.js";
import { cadaUm } from "../../utils/cada-um.js";
import { diaPorExtenso } from "../../utils/calendario.js";
import { agora } from "../../utils/relogio.js";
import { encerrarTodas } from "../acesso/sessao.service.js";
import { exigirSenha } from "../conta/seguranca.service.js";
import { enviouSobAlerta, travarUnidades } from "../alertas/alertas.service.js";
import { sairDasTurmas } from "../turmas/turmas-sair.service.js";
import { suspensaoAtiva } from "../suspensao/suspensao.service.js";
import { tentarEmail } from "../emails/emails.service.js";
import { avisarExclusao, esvaziarConta, senhaDeNinguem, tirarDoDisco } from "./esvaziar.service.js";
import { pendencias } from "./pendencias.service.js";

/** Autônomo primeiro, como faz a reserva. Empresa antes da conta, como faz o encerramento dela. */
async function travar(id, transaction) {
  await Autonomo.findByPk(id, { lock: true, transaction });
  const gestor = await Gestor.findOne({ where: { contaId: id }, transaction });
  if (gestor) await Empresa.findByPk(gestor.empresaId, { lock: transaction.LOCK.NO_KEY_UPDATE, transaction });
  if (gestor?.vinculo === "socio") await travarUnidades(gestor.empresaId, transaction); // sem ele, os convidados podem depender da procuração
  return { gestor, conta: await Conta.findByPk(id, { lock: true, transaction }) };
}
/** O que segura a conta, ou null. `ate` vazio: só a equipe libera. Chamar com a conta travada: quem marca o alerta trava a mesma conta, então o pedido feito antes também espera. */
async function presa(conta, transaction) {
  if (conta.situacao === "desativada" || await enviouSobAlerta(conta.id, transaction)) return { ate: null };
  const s = conta.tipo === "autonomo" && await suspensaoAtiva(conta.id, transaction);
  return s ? { ate: s.ate } : null;
}
/** Antes de pedir a senha: o que falta resolver e se a conta só vai ficar inativada. Nada muda. */
export const preverExclusao = ({ id }) => sequelize.transaction(async (transaction) => {
  const { conta, gestor } = await travar(id, transaction);
  return { pendencias: await pendencias(conta, gestor, transaction), inativada: await presa(conta, transaction) };
});
export async function excluirConta({ id }, senha) {
  await exigirSenha(await Conta.findByPk(id), senha);
  const ninguemSabe = await senhaDeNinguem();
  const { arquivos, email, inativada, turmas } = await sequelize.transaction(async (transaction) => {
    const { conta, gestor } = await travar(id, transaction);
    if (!conta || conta.excluidaEm || conta.exclusaoPedidaEm) throw semSessao();
    const falta = await pendencias(conta, gestor, transaction);
    if (falta.length) throw naoPermitido("conta-com-pendencia", falta.map((f) => f.texto).join(" "), { pendencias: falta });
    const presaPor = await presa(conta, transaction), saiu = await sairDasTurmas(id, { motivo: "exclusao", por: id }, "", transaction);
    if (!presaPor) return { email: conta.email, arquivos: await esvaziarConta(conta, gestor, ninguemSabe, transaction) };
    await conta.update({ exclusaoPedidaEm: agora() }, { transaction });
    await encerrarTodas(id, { transaction });
    await Auditoria.create({ contaId: id, acao: "conta.inativar", alvo: id, detalhe: { ate: presaPor.ate } }, { transaction });
    return { email: conta.email, arquivos: [], inativada: presaPor, turmas: saiu };
  });
  await tirarDoDisco(arquivos);
  if (!inativada) { await avisarExclusao(email); return null; }
  await tentarEmail(email, "conta-inativada", { ate: inativada.ate ? diaPorExtenso(inativada.ate) : "", turmas: turmas.join(", ") }); // quem pediu para sair não entra mais para ler o aviso
  return { situacao: "inativada", ate: inativada.ate };
}
/** Tarefa: a suspensão acabou, ou a equipe reativou. Agora a exclusão pedida acontece. */
export async function terminarExclusoes() {
  const lista = await sequelize.query("SELECT id FROM contas WHERE exclusao_pedida_em IS NOT NULL AND excluida_em IS NULL AND situacao = 'ativa' ORDER BY exclusao_pedida_em LIMIT 200", { type: QueryTypes.SELECT });
  return cadaUm(lista, async ({ id }) => {
    const ninguemSabe = await senhaDeNinguem();
    const feito = await sequelize.transaction(async (transaction) => {
      const { conta, gestor } = await travar(id, transaction);
      // Um valor creditado nesse meio tempo ainda precisa ser pago antes.
      if (conta.excluidaEm || !conta.exclusaoPedidaEm || await presa(conta, transaction) || (await pendencias(conta, gestor, transaction)).length) return null;
      return { email: conta.email, arquivos: await esvaziarConta(conta, gestor, ninguemSabe, transaction) };
    });
    if (!feito) return;
    await tirarDoDisco(feito.arquivos);
    await avisarExclusao(feito.email);
  }, { juntos: 1 });
}
