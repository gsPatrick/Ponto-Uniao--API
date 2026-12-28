/** Quem é dono na equipe. O primeiro vem do servidor (scripts/definir-dono.js); os outros, um dono escolhe. O banco não deixa ficar sem nenhum. */
import { Auditoria, Conta, sequelize } from "../../models/index.js";
import { naoExiste, naoPermitido } from "../../utils/app-error.js";
import { agora } from "../../utils/relogio.js";
import { exigirSenha } from "../conta/seguranca.service.js";
import { tentarEmails } from "../emails/emails.service.js";

const DA_EQUIPE = { tipo: "equipe", excluidaEm: null };
/** Todo dono fica sabendo do que mexe com o dinheiro. Chame depois de gravar. */
export async function avisarDonos(titulo, texto, mais = []) {
  const donos = await Conta.findAll({ where: { ...DA_EQUIPE, donoEquipe: true, situacao: "ativa" }, attributes: ["email"] });
  await tentarEmails([...new Set([...donos.map((d) => d.email), ...mais])].map((para) => ({ para, modelo: "aviso-do-dono", dados: { area: "equipe", titulo, texto } })));
}
export async function listar() {
  const contas = await Conta.findAll({ where: DA_EQUIPE, attributes: ["id", "email", "donoEquipe", "situacao"], order: [["donoEquipe", "DESC"], ["email", "ASC"]] });
  return { contas: contas.map((c) => ({ id: c.id, email: c.email, dono: c.donoEquipe, situacao: c.situacao })) };
}
/** `por` nulo: veio do servidor. Devolve a conta, ou nulo se nada mudou. */
export async function gravarDono(onde, dono, { por = null, ip = "" } = {}) {
  try {
    return await sequelize.transaction(async (transaction) => {
      const c = await Conta.findOne({ where: { ...DA_EQUIPE, ...onde }, lock: true, transaction });
      if (!c) throw naoExiste("Não encontramos esta conta da equipe.");
      if (dono && c.situacao !== "ativa") throw naoPermitido("conta-desativada", "Esta conta está desativada.");
      if (c.donoEquipe === dono) return null;
      await c.update({ donoEquipe: dono }, { transaction });
      await Auditoria.create({ contaId: por, acao: dono ? "equipe.dono.dar" : "equipe.dono.tirar", alvo: c.id, detalhe: por ? {} : { origem: "servidor" }, ip, em: agora() }, { transaction });
      return c;
    });
  } catch (e) {
    if (e.original?.message === "ultimo-dono") throw naoPermitido("ultimo-dono", "A equipe precisa de um dono. Escolha outro antes.");
    throw e;
  }
}
export async function mudarDono(equipe, id, { dono, senha }, ip) {
  await exigirSenha(equipe, senha);
  const c = await gravarDono({ id }, dono, { por: equipe.id, ip });
  if (c) await avisarDonos(dono ? "A equipe tem um novo dono" : "Um dono saiu", `${c.email} ${dono ? "agora pode" : "não pode mais"} mexer no gateway de pagamento. Quem mudou: ${equipe.email}.`, [c.email]);
  return listar();
}
