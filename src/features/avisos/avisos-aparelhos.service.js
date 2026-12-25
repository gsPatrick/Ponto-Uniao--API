/** Aparelhos que recebem avisos com o aplicativo fechado. */
import { randomUUID } from "node:crypto";
import { setTimeout as esperar } from "node:timers/promises";
import { Op } from "sequelize";
import { EXEMPLO_DE } from "../../config/conteudo/avisos.js";
import { env } from "../../config/env.js";
import { contar } from "../../middlewares/limite.js";
import { Conta, Inscricao, sequelize } from "../../models/index.js";
import { chavePublica, enviarPush, inscricaoValida } from "../../providers/push/index.js";
import { AppError, foraDoAr, invalido, naoExiste, venceu } from "../../utils/app-error.js";
import { conteudoAtual } from "../conteudo/conteudo-atual.service.js";
import { APARELHOS_MAX, AREA, EXEMPLOS, TESTE_ESPERA_MS, TESTES_MINUTO } from "./avisos.constants.js";
import { mensagemPush } from "./avisos-mensagem.service.js";
import { montarCom } from "./avisos-textos.service.js";

export function chave() {
  const publica = chavePublica();
  if (!publica) throw new AppError(503, "desligado", "Os avisos no aparelho estão desligados agora.");
  return { chave: publica };
}
/** O mesmo aparelho pode trocar de conta: quem se registrou por último é quem recebe. */
export async function inscrever(conta, sessao, { endpoint, keys }) {
  chave();
  const nova = { contaId: conta.id, sessaoId: sessao.id, endpoint, p256dh: keys.p256dh, auth: keys.auth };
  if (!inscricaoValida(nova)) throw invalido("invalido", "Este aparelho não pode receber avisos.");
  await sequelize.transaction(async (transaction) => {
    await Conta.findByPk(conta.id, { attributes: ["id"], lock: true, transaction });
    await Inscricao.upsert(nova, { conflictFields: ["endpoint"], fields: ["contaId", "sessaoId", "p256dh", "auth", "atualizadoEm"], transaction });
    const sobram = await Inscricao.findAll({ where: { contaId: conta.id }, attributes: ["id"], order: [["atualizadoEm", "DESC"]], offset: APARELHOS_MAX, transaction });
    if (sobram.length) await Inscricao.destroy({ where: { id: sobram.map((i) => i.id) }, transaction });
  });
  return { ok: true };
}
/** Sem `endpoint`, tira o que este acesso registrou. Repetir não é erro. */
export const remover = (conta, sessao, endpoint) => Inscricao.destroy({ where: { contaId: conta.id, ...(endpoint ? { endpoint } : { sessaoId: sessao.id }) } });

/** Um exemplo para o próprio aparelho. O texto é nosso, nunca de quem chama. */
export async function testar(conta, sessao, { kind, endpoint }) {
  chave();
  const area = AREA[conta.tipo], exemplo = EXEMPLOS[area]?.[kind];
  if (!exemplo) throw invalido("invalido", "Este exemplo não existe.");
  const aparelho = await Inscricao.findOne({ where: { contaId: conta.id, ...(endpoint ? { endpoint } : { sessaoId: sessao.id }) }, order: [["atualizadoEm", "DESC"]] });
  if (!aparelho) throw naoExiste("Este aparelho ainda não recebe avisos. Ligue os avisos primeiro.");
  // A tela procura "muitos" para dizer quanto esperar.
  await contar(`aviso-teste:${conta.id}`, TESTES_MINUTO, 60).catch((e) => { throw e instanceof AppError ? new AppError(429, "muitos", "Muitos testes seguidos. Espere um minuto.", e.extra) : e; });
  if (!env.teste) await esperar(TESTE_ESPERA_MS);
  const { titulo, texto, botao } = montarCom(exemplo, EXEMPLO_DE, (await conteudoAtual()).avisos);
  const r = await enviarPush(aparelho, mensagemPush({ area, tipo: kind, titulo, texto, botao, id: randomUUID() }, { numero: 1, teste: true }), { ttl: 60 });
  if (r === "sumiu") { await esquecer([aparelho.id]); throw venceu("sumiu", "Este aparelho saiu da lista. Desligue e ligue de novo."); }
  if (r === "falhou") throw foraDoAr("O teste não saiu. Confira a internet e tente de novo.");
  return { ok: true };
}
export const esquecer = (ids) => Inscricao.destroy({ where: { id: { [Op.in]: ids } } });
