/**
 * Segunda etapa: manda. A posse da entrega vale por minutos e nenhuma transação fica aberta enquanto a rede responde.
 * Vai em lotes de poucas contas, e o banco é usado uma leitura por vez: com muito aviso para sair, sobra conexão para quem está na API.
 */
import { QueryTypes } from "sequelize";
import { Conta, Entrega, Evento, Gestor, sequelize } from "../../models/index.js";
import { emFila } from "../../utils/em-fila.js";
import { log } from "../../utils/log.js";
import { agora, daqui } from "../../utils/relogio.js";
import { AREA, ESPERAS_MIN, JUNTOS, POSSE_MIN } from "./avisos.constants.js";
import { esquecer } from "./avisos-aparelhos.service.js";
import { porEmail } from "./avisos-email.service.js";
import { porPush } from "./avisos-push.service.js";
import { comPadroes, gestorVe, querReceber, velho } from "./avisos-regras.service.js";

const CONTAS = 10, SEGUNDOS = 20;
/** Uma fila por canal: o e-mail lento não segura a notificação. */
const CANAL = { push: { escolha: "canalCelular", preparar: porPush }, email: { escolha: "canalEmail", preparar: porEmail } };

/** Pega tudo o que venceu destas contas de uma vez, para o "mais de três viram um" valer. */
async function pegar(canal) {
  const quando = agora();
  const contas = (await sequelize.query("SELECT conta_id FROM entregas WHERE situacao = 'esperando' AND canal = :canal AND proxima_em <= :quando GROUP BY conta_id ORDER BY min(proxima_em) LIMIT :limite", { replacements: { canal, quando, limite: CONTAS }, type: QueryTypes.SELECT })).map((l) => l.conta_id);
  if (!contas.length) return [];
  const [linhas] = await sequelize.query(`UPDATE entregas SET tentativas = tentativas + 1, proxima_em = :posse, atualizado_em = now()
    WHERE id IN (SELECT id FROM entregas WHERE situacao = 'esperando' AND canal = :canal AND proxima_em <= :quando AND conta_id IN (:contas) FOR UPDATE SKIP LOCKED)
    RETURNING id, evento_id AS "eventoId", conta_id AS "contaId", canal, tentativas, erro, conteudo_versao AS "conteudoVersao"`, { replacements: { canal, quando, contas, posse: daqui({ minutos: POSSE_MIN }) } });
  return linhas;
}
const fechar = (ids, campos) => ids.length && Entrega.update(campos, { where: { id: ids, situacao: "esperando" } });
/** Falhou: espera cada vez mais, até desistir. */
const adiar = (e, erro) => fechar([e.id], e.tentativas > ESPERAS_MIN.length ? { situacao: "falhou", erro } : { proximaEm: daqui({ minutos: ESPERAS_MIN[e.tentativas - 1] }), erro });

/** A pessoa pode ter mudado de ideia, lido no sino ou saído da empresa enquanto o aviso esperava. */
function motivoParaNaoIr(entrega, { conta, gestor, evento, lidos }) {
  const area = AREA[conta.tipo], prefs = comPadroes(conta.preferencias);
  if (conta.excluidaEm || (evento.empresaId && !(gestor && gestorVe(gestor, evento)))) return "Esta pessoa não recebe mais.";
  if (!prefs[CANAL[entrega.canal].escolha] || !querReceber(area, evento.tipo, prefs)) return "A pessoa desligou.";
  if (velho(area, evento, { folga: true })) return "Ficou velho.";
  return lidos.has(`${conta.id} e${evento.em.getTime()}-${evento.id}`) ? "Já foi lido no sino." : "";
}
async function carregar(linhas) {
  const contas = [...new Set(linhas.map((l) => l.contaId))];
  const [cs, es, gs, ls] = await emFila([
    () => Conta.findAll({ where: { id: contas } }), () => Evento.findAll({ where: { id: [...new Set(linhas.map((l) => l.eventoId))] } }), () => Gestor.findAll({ where: { contaId: contas, removidoEm: null }, include: "empresa" }),
    () => sequelize.query("SELECT conta_id, chave FROM avisos_lidos WHERE conta_id IN (:contas) AND em > :desde", { replacements: { contas, desde: daqui({ dias: -2 }) }, type: QueryTypes.SELECT }),
  ]);
  const por = (lista, chave) => new Map(lista.map((x) => [x[chave], x]));
  return { contas: por(cs, "id"), eventos: por(es, "id"), gestores: por(gs, "contaId"), lidos: new Set(ls.map((l) => `${l.conta_id} ${l.chave}`)) };
}
/** Lê e confere, com o banco. Devolve o que falta mandar, ou nada. */
async function preparar(entregas, dados) {
  const [{ contaId, canal }] = entregas, conta = dados.contas.get(contaId), gestor = dados.gestores.get(contaId);
  const vao = [];
  for (const e of entregas) {
    const evento = dados.eventos.get(e.eventoId);
    const motivo = motivoParaNaoIr(e, { conta, gestor, evento, lidos: dados.lidos });
    if (motivo) await fechar([e.id], { situacao: "dispensada", erro: motivo }); else vao.push({ ...e, evento });
  }
  if (!vao.length) return null;
  vao.sort((a, b) => a.evento.em - b.evento.em);
  const { dispensada, enviar } = await CANAL[canal].preparar({ conta, gestor, avisos: vao, juntar: vao.length > JUNTOS });
  return { vao, enviar: enviar ?? (async () => ({ dispensada })) };
}
/** `faltou`: id da entrega → motivo. O que não está nele chegou, e não vai de novo. */
async function anotar(vao, { dispensada, faltou = new Map(), sumiram = [] }) {
  if (sumiram.length) await esquecer(sumiram);
  await fechar(vao.filter((e) => !faltou.has(e.id)).map((e) => e.id), dispensada ? { situacao: "dispensada", erro: dispensada } : { situacao: "enviada", erro: "" });
  for (const e of vao) if (faltou.has(e.id)) await adiar(e, faltou.get(e.id));
}
const tentar = async (fn) => { try { return await fn(); } catch (e) { log.error({ motivo: e.message }, "grupo de avisos não saiu"); return null; } };
/** Devolve quantas entregas tratou. Pode rodar em várias cópias da API ao mesmo tempo. O que não coube no tempo fica para a próxima volta. */
async function entregarPor(canal) {
  let feitas = 0;
  for (const fim = performance.now() + SEGUNDOS * 1000; performance.now() < fim;) {
    const linhas = await pegar(canal);
    if (!linhas.length) break;
    const dados = await carregar(linhas), prontos = [];
    for (const g of Map.groupBy(linhas, (l) => `${l.contaId} ${l.canal}`).values()) prontos.push(await tentar(() => preparar(g, dados)));
    // A rede responde para todos ao mesmo tempo. Cada resposta é anotada assim que chega, uma por vez: um envio lento não segura o registro dos outros.
    let anotando = Promise.resolve();
    await Promise.all(prontos.filter(Boolean).map(async ({ vao, enviar }) => {
      const r = await tentar(enviar);
      if (r) await (anotando = anotando.then(() => tentar(() => anotar(vao, r))));
    }));
    feitas += linhas.length;
  }
  return feitas;
}
export const entregarNoAparelho = () => entregarPor("push");
export const entregarNoEmail = () => entregarPor("email");
/** As duas filas, uma depois da outra. */
export const entregar = async () => (await entregarNoAparelho()) + (await entregarNoEmail());
