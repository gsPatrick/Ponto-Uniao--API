/** Quem entra no painel. Só o dono abre e fecha, com a senha dele. A pessoa cria a própria senha pelo código do e-mail: ninguém digita a senha de outro. */
import { contar } from "../../middlewares/limite.js";
import { Auditoria, Conta, sequelize } from "../../models/index.js";
import { naoExiste, naoPermitido } from "../../utils/app-error.js";
import { guardarSenha, segredo } from "../../utils/cripto.js";
import { agora } from "../../utils/relogio.js";
import { encerrarTodas } from "../acesso/sessao.service.js";
import { exigirSenha } from "../conta/seguranca.service.js";
import { tentarEmail } from "../emails/emails.service.js";
import { avisarDonos, listar } from "./equipe-donos.service.js";

const POR_HORA = 20;
const jaTem = (c) => naoPermitido("ja-tem-acesso", c?.situacao === "desativada" ? "Este e-mail já teve acesso e está desativado. Toque em Reativar na lista." : "Este e-mail já tem acesso ao painel. Para criar outra senha, a pessoa toca em Esqueci a senha.", { campo: "email" });

export async function criarAcesso(equipe, { email, senha }, ip) {
  await contar(`acesso-equipe:${equipe.id}`, POR_HORA, 3600);
  await exigirSenha(equipe, senha);
  const antes = await Conta.findOne({ where: { tipo: "equipe", email, excluidaEm: null } });
  if (antes) throw jaTem(antes);
  const senhaHash = await guardarSenha(segredo()); // ninguém sabe esta: só serve para a conta não abrir antes do código
  try {
    await sequelize.transaction(async (transaction) => {
      const c = await Conta.create({ tipo: "equipe", email, senhaHash, emailConfirmadoEm: agora(), duasEtapas: true, preferencias: { guia: "dados" } }, { transaction });
      await Auditoria.create({ contaId: equipe.id, acao: "equipe.acesso.criar", alvo: c.id, ip, em: agora() }, { transaction });
    });
  } catch (e) { if (e.name === "SequelizeUniqueConstraintError") throw jaTem(); throw e; } // dois donos ao mesmo tempo
  await tentarEmail(email, "acesso-equipe", { area: "equipe" });
  await avisarDonos("Um acesso novo ao painel", `${email} agora pode entrar no painel. Quem deu o acesso: ${equipe.email}.`);
  return listar();
}
/** Desativar tira a pessoa na hora, de todos os aparelhos. O que ela já fez continua no registro. */
export async function mudarAcesso(equipe, id, { ativo, senha }, ip) {
  await exigirSenha(equipe, senha);
  if (id === equipe.id) throw naoPermitido("voce-mesmo", "Você não pode desativar o próprio acesso.");
  const mudou = await sequelize.transaction(async (transaction) => {
    const c = await Conta.findOne({ where: { id, tipo: "equipe", excluidaEm: null }, lock: true, transaction });
    if (!c) throw naoExiste("Não encontramos esta conta da equipe.");
    if (!ativo && c.donoEquipe) throw naoPermitido("e-dono", "Esta pessoa é dona do painel. Tire de dono antes de desativar.");
    if ((c.situacao === "ativa") === ativo) return null;
    await c.update({ situacao: ativo ? "ativa" : "desativada" }, { transaction });
    if (!ativo) await encerrarTodas(c.id, { transaction });
    await Auditoria.create({ contaId: equipe.id, acao: ativo ? "equipe.acesso.voltar" : "equipe.acesso.tirar", alvo: c.id, ip, em: agora() }, { transaction });
    return c;
  });
  if (mudou) await avisarDonos(ativo ? "Um acesso ao painel voltou" : "Um acesso ao painel foi desativado", `${mudou.email} ${ativo ? "pode entrar de novo" : "não entra mais"} no painel. Quem mudou: ${equipe.email}.`);
  return listar();
}
