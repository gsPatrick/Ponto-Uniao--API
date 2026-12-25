/**
 * A comissão sai do gateway para a conta do Ponto União, uma vez por semana, no dia do Pix da semana. As pessoas vêm antes: enquanto houver Pix delas
 * esperando, a comissão espera. Só sai o que sobra depois de cobrir empresas, pessoas e a reserva. Assim a tarifa da Efí sai da comissão, e nunca de mais ninguém.
 */
import { randomUUID } from "node:crypto";
import { Op } from "sequelize";
import { Auditoria, Comissao, Repasse, sequelize } from "../../models/index.js";
import { abrirCredencial, efiDe } from "../../providers/pagamentos/efi/aberta.js";
import { reais } from "../../utils/horas.js";
import { log } from "../../utils/log.js";
import { agora, daqui } from "../../utils/relogio.js";
import { diaDaSemana, diaEm, somarDias } from "../../utils/tempo.js";
import { regrasAgora } from "../regras/regras-ler.service.js";
import { exigirSenha } from "../conta/seguranca.service.js";
import { devolucaoAConferir } from "../pagamentos/devolucao.service.js";
import { lerConferencia } from "./conferencia.service.js";
import { travarGateway } from "./falta-para-ativar.service.js";

const CERTEZA_MIN = 10; // depois disso, o que a Efí não acha não existe lá
const tela = (x) => ({ id: x.id, semana: x.semana, valor: reais(x.centavos), situacao: x.situacao, motivo: x.motivo, pagoEm: x.pagoEm, criadaEm: x.criadoEm });
export const listarComissoes = async () => (await Comissao.findAll({ order: [["criadoEm", "DESC"]], limit: 30 })).map(tela);

/** Segue o que a Efí disser. Repetido ou fora de ordem, o efeito é um só. */
async function aplicar(id, { situacao, motivo = "", em }) {
  if (situacao === "pago") await Comissao.update({ situacao: "pago", motivo: "", pagoEm: em ?? agora() }, { where: { id, situacao: { [Op.ne]: "pago" } } });
  if (situacao === "falhou") await Comissao.update({ situacao: "falhou", motivo }, { where: { id, situacao: "enviando" } });
}
async function enviar(x) {
  const chave = (await abrirCredencial(x.credencialId)).chaveComissao, antes = x.tentadoEm;
  await x.update({ tentadoEm: agora() });
  try { await aplicar(x.id, await efiDe(x).enviarPix({ id: x.idExterno, centavos: Number(x.centavos), tipo: "conta", chave })); } catch (e) {
    log.error({ comissao: x.id, motivo: e.message }, "a comissão não saiu");
    // Recusa certa, e nenhuma tentativa em dúvida antes: esta acabou, e outra pode nascer amanhã.
    if (e.name === "ErroDaEfi" && !e.incerto && !antes) await aplicar(x.id, { situacao: "falhou", motivo: "A Efí recusou. O sistema tenta de novo no dia seguinte." });
  }
}
/** De cinco em cinco minutos, e quando chega um aviso. */
export async function conferirComissoes(idExterno) {
  for (const x of await Comissao.findAll({ where: idExterno ? { idExterno } : { situacao: "enviando" } })) try {
    const r = await efiDe(x).consultarPix(x.idExterno);
    if (r.situacao !== "desconhecido") await aplicar(x.id, r); else if (x.situacao === "enviando" && (!x.tentadoEm || x.tentadoEm < daqui({ minutos: -CERTEZA_MIN }))) await enviar(x);
  } catch (e) { log.error({ comissao: x.id, motivo: e.message }, "a comissão não foi conferida"); }
}
/** Devolve por que não saiu, ou a comissão. `pedida`: o dono pediu agora, sem esperar o dia. */
export async function separarComissao({ pedida = false } = {}) {
  const hoje = diaEm(agora()), { valores } = await regrasAgora(), semana = somarDias(hoje, -((diaDaSemana(hoje) - valores.REPASSE_DIA_SEMANA + 7) % 7));
  if (await Comissao.count({ where: { semana, situacao: { [Op.ne]: "falhou" } } })) return { feita: false, porque: "A comissão desta semana já foi separada." };
  if (await Repasse.count({ where: { modo: "automatico", situacao: "enviando" } })) return { feita: false, porque: "Ainda há Pix de pessoas para sair. Elas vêm antes." };
  if (await devolucaoAConferir()) return { feita: false, porque: "Há Pix devolvido para a equipe registrar." };
  let x; try { x = await lerConferencia(); } catch (e) { if (e.code !== "sem-gateway" || pedida) throw e; return { feita: false, porque: e.message }; }
  if (!x.c.finais.chaveComissao) return { feita: false, porque: "Falta a chave Pix da comissão." };
  const centavos = Math.min(x.comissao, x.sobra);
  if (!x.firme || x.falta || centavos <= 0) return { feita: false, porque: x.comissao <= 0 ? "Não há comissão para separar." : "O dinheiro na conta não sobra depois de cobrir empresas, pessoas e reserva." };
  const nova = await sequelize.transaction(async (transaction) => {
    await travarGateway(transaction);
    if (await Comissao.count({ where: { [Op.or]: [{ semana, situacao: { [Op.ne]: "falhou" } }, { situacao: "enviando" }] }, transaction })) return null;
    const id = randomUUID(), c = await Comissao.create({ id, credencialId: x.c.id, semana, centavos, idExterno: `com-${id}-1` }, { transaction });
    await Auditoria.create({ acao: "gateway.comissao", alvo: id, detalhe: { semana, centavos, ganha: x.comissao, sobra: x.sobra }, em: agora() }, { transaction });
    return c;
  });
  if (!nova) return { feita: false, porque: "A comissão desta semana já foi separada." };
  await enviar(nova);
  return { feita: true, comissao: tela(await nova.reload()) };
}
export async function pedirComissao(equipe, { senha }) { await exigirSenha(equipe, senha); return separarComissao({ pedida: true }); }
