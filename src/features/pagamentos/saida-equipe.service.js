/** O que a equipe faz com um Pix do gateway que está esperando: conferir a chave e soltar, ou, só o dono, assumir para pagar à mão. */
import { Auditoria, Repasse, sequelize } from "../../models/index.js";
import { provedorDe } from "../../providers/pagamentos/index.js";
import { conflito, foraDoAr, naoExiste } from "../../utils/app-error.js";
import { agora, daqui } from "../../utils/relogio.js";
import { exigirSenha } from "../conta/seguranca.service.js";
import { exigirConferencia } from "./chave-alerta.service.js";
import { aplicarPix, enviar, travarCarteira } from "./pix.service.js";

const CERTEZA_MIN = 10; // depois disso, um Pix que a Efí não acha não existe lá
const achar = async (id) => { const r = await Repasse.findByPk(id); if (!r) throw naoExiste("Não encontramos este Pix."); return r; };
const comPix = (alvo, fn) => sequelize.transaction(async (transaction) => { const autonomo = await travarCarteira(alvo.contaId, transaction); return fn(await Repasse.findByPk(alvo.id, { lock: true, transaction }), autonomo, transaction); });
const anotar = (equipe, acao, r, detalhe, ip, transaction) => Auditoria.create({ contaId: equipe.id, acao, alvo: r.id, detalhe: { idExterno: r.idExterno, centavos: r.centavos, chave: r.chaveMascarada, ...detalhe }, ip, em: agora() }, { transaction });
const tela = async (id) => { const r = await Repasse.findByPk(id); return { id, situacao: r.situacao, espera: r.esperaMotivo, desde: r.esperaDesde }; };

/** `conferido`: o horário da troca que a pessoa da equipe viu. Outra troca no meio pede outra conferência. */
export async function soltarChave(equipe, id, conferido, ip) {
  const r = await comPix(await achar(id), async (x, autonomo, transaction) => {
    if (x.situacao !== "enviando" || x.esperaMotivo !== "chave") throw conflito("situacao", "Este Pix não está esperando a conferência da chave.");
    const alerta = await exigirConferencia(x, autonomo, conferido, transaction);
    await anotar(equipe, "pix.chave-conferida", x, { conferido: alerta }, ip, transaction);
    return x.update({ chaveConferidaEm: alerta?.trocadaEm ?? null, esperaMotivo: "fila", esperaDesde: agora() }, { transaction });
  });
  await enviar(r);
  return tela(id);
}
/** Depois daqui o sistema não manda mais este Pix: a equipe paga pelo banco e marca como feito. Só com a certeza de que ele não está na Efí. */
export async function assumir(equipe, id, { senha, motivo }, ip) {
  await exigirSenha(equipe, senha);
  const alvo = await achar(id);
  if (alvo.modo !== "automatico" || alvo.situacao !== "enviando") throw conflito("situacao", "Este Pix já saiu ou já está com a equipe. Só dá para pagar à mão um Pix parado.");
  if (alvo.esperaMotivo === "equipe") return tela(id);
  // Nunca tentado: não há o que perguntar, e a credencial dele pode nem existir mais.
  let la = { situacao: "desconhecido" }; if (alvo.tentadoEm) try { la = await provedorDe(alvo).consultarPix(alvo.idExterno); } catch { throw foraDoAr("A Efí não respondeu. Sem a resposta dela, este Pix não pode ser pago à mão."); }
  if (la.situacao === "pago") await aplicarPix({ ...la, id: alvo.idExterno });
  if (!["desconhecido", "falhou"].includes(la.situacao)) throw conflito("esta-na-efi", la.situacao === "pago" ? "Este Pix já foi pago pela Efí." : "Este Pix já está na Efí. Espere ela terminar.");
  await comPix(alvo, async (r, _autonomo, transaction) => {
    if (r.situacao !== "enviando" || r.idExterno !== alvo.idExterno || +(r.tentadoEm ?? 0) !== +(alvo.tentadoEm ?? 0)) throw conflito("situacao", "Este Pix mudou agora. Atualize a tela.");
    if (la.situacao === "desconhecido" && r.tentadoEm > daqui({ minutos: -CERTEZA_MIN })) throw conflito("espere", "Este Pix foi tentado há pouco. Espere alguns minutos para ter certeza de que ele não saiu.");
    await anotar(equipe, "pix.assumir", r, { motivo, antes: r.esperaMotivo }, ip, transaction);
    await r.update({ esperaMotivo: "equipe", esperaDesde: agora() }, { transaction });
  });
  return tela(id);
}
