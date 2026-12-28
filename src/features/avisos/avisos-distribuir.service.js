/** Primeira etapa: de cada aviso novo, quem recebe e por onde. Só banco: a rede fica para a entrega. */
import { Op } from "sequelize";
import { Conta, Entrega, Evento, Gestor, Missao, Unidade, sequelize } from "../../models/index.js";
import { agora } from "../../utils/relogio.js";
import { FUSO } from "../../utils/tempo.js";
import { versaoDoConteudo } from "../conteudo/conteudos-ler.service.js";
import { AREA, CHAVE_PIX } from "./avisos.constants.js";
import { canalLigado } from "./avisos-textos.service.js";
import { comPadroes, gestorVe, quandoSai, querReceber, velho } from "./avisos-regras.service.js";

const LOTE = 200, SEGUNDOS = 20;
const CANAIS = [["push", "canalCelular"], ["email", "canalEmail"], ["whats", "canalWhats"]];
const DA_CONTA = { attributes: ["id", "tipo", "preferencias"], where: { excluidaEm: null } };
const mapa = (lista, chave = "id") => new Map(lista.map((x) => [x[chave], x]));
const unicos = (lista) => [...new Set(lista.filter(Boolean))];

function entregasDe(evento, conta, fuso, conteudoVersao, canais) {
  const area = AREA[conta.tipo], prefs = comPadroes(conta.preferencias);
  if (area === "equipe" || !querReceber(area, evento.tipo, prefs) || velho(area, evento)) return [];
  const proximaEm = quandoSai(area, evento.tipo, prefs, agora(), fuso);
  // O Pix com comprovante já manda o próprio e-mail (features/pagamentos): dois iguais seriam engano.
  // A troca da chave Pix também: o e-mail dela sai sempre, mesmo com os avisos por e-mail desligados.
  const jaVai = (canal) => canal === "email" && area === "autonomo" && ((["pix", "antecipacao"].includes(evento.tipo) && prefs.comprovante) || !!evento.chave?.startsWith(CHAVE_PIX));
  return canais.filter(([canal, escolha]) => prefs[escolha] && !jaVai(canal)).map(([canal]) => ({
    eventoId: evento.id, contaId: conta.id, canal, proximaEm, tentativas: 0, conteudoVersao,
    ...(canal === "whats" ? { situacao: "dispensada", erro: "Sem fornecedor de WhatsApp." } : { situacao: "esperando", erro: "" }),
  }));
}
/** Duas cópias da API pegam avisos diferentes: a que chega depois pula os que a outra segurou. Devolve quantos distribuiu. */
export const distribuir = () => sequelize.transaction(async (transaction) => {
  const eventos = await Evento.findAll({ where: { distribuidoEm: null }, order: [["em", "ASC"]], limit: LOTE, lock: transaction.LOCK.UPDATE, skipLocked: true, transaction });
  if (!eventos.length) return 0;
  const buscar = (Model, ids, opcoes) => (ids.length ? Model.findAll({ ...opcoes, where: { ...opcoes?.where, id: { [Op.in]: ids } }, transaction }) : []);
  const empresas = unicos(eventos.map((e) => e.empresaId));
  const [contas, gestores, missoes, unidades] = [
    mapa(await buscar(Conta, unicos(eventos.map((e) => e.contaId)), DA_CONTA)),
    empresas.length ? await Gestor.findAll({ where: { empresaId: empresas, removidoEm: null, contaId: { [Op.ne]: null } }, include: { model: Conta, as: "conta", required: true, ...DA_CONTA }, transaction }) : [],
    mapa(await buscar(Missao, unicos(eventos.map((e) => e.missaoId)), { attributes: ["id", "fuso"] })),
    mapa(await buscar(Unidade, unicos(eventos.map((e) => e.unidadeId)), { attributes: ["id", "fuso"] })),
  ];
  const versao = await versaoDoConteudo(transaction), entregas = [];
  for (const e of eventos) {
    const quem = e.contaId ? [contas.get(e.contaId)].filter(Boolean) : gestores.filter((g) => gestorVe(g, e)).map((g) => g.conta);
    const fuso = missoes.get(e.missaoId)?.fuso ?? unidades.get(e.unidadeId)?.fuso ?? FUSO;
    // O que a equipe tinha ligado quando o aviso nasceu. O WhatsApp ainda não tem fornecedor, nem botão no painel.
    const [push, email] = [await canalLigado(e, "celular", transaction), await canalLigado(e, "email", transaction)], canais = CANAIS.filter(([canal]) => ({ push, email }[canal] ?? true));
    entregas.push(...quem.flatMap((c) => entregasDe(e, c, fuso, versao, canais)));
  }
  await Entrega.bulkCreate(entregas, { ignoreDuplicates: true, transaction });
  await Evento.update({ distribuidoEm: agora() }, { where: { id: eventos.map((e) => e.id) }, transaction });
  return eventos.length;
});
/** Para a tarefa: lote atrás de lote. Um aviso para milhares de pessoas não espera cinco segundos a cada duzentas. */
export async function distribuirTudo() {
  let feitos = 0;
  for (const fim = performance.now() + SEGUNDOS * 1000; performance.now() < fim;) { const n = await distribuir(); feitos += n; if (n < LOTE) break; }
  return feitos;
}
