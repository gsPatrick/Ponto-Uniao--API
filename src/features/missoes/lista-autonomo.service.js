/** As missões que o autônomo vê, no formato do front: a lista de vagas, as que ele marcou e o que entra em /autonomo/base. */
import { Op, literal } from "sequelize";
import { Missao, Participacao } from "../../models/index.js";
import { kmEntre } from "../../utils/distancia.js";
import { agora } from "../../utils/relogio.js";
import { paraAutonomo } from "../participacao/missao-formato.service.js";
import { COM_GENTE, FORA, SEM_CULPA } from "../participacao/participacao.service.js";
import { fichaDe } from "./requisitos.service.js";
import { buscarVagas } from "./vagas-busca.service.js";

const PADRAO = { distancia: "todas", minimo: "0", funcoes: [], dias: [], periodos: [], liberadas: false };
const BASE_DIAS = 60;
const BASE_VAGAS = 200;
/** Os filtros que a pessoa guardou; o que vier no pedido vale mais. */
const filtrosDe = (conta, pedidos) => {
  const p = conta.preferencias;
  const salvos = Object.fromEntries(Object.keys(PADRAO).map((k) => [k, p[k] ?? PADRAO[k]]));
  return { ...salvos, bloqueados: p.bloqueados || [], ...Object.fromEntries(Object.entries(pedidos).filter(([, v]) => v !== undefined)) };
};
export const verMissao = (m, autonomo) => paraAutonomo(m, autonomo.contaId, { km: kmEntre(autonomo, m) });
/** A lista leva só o que o cartão mostra; recado e endereço vêm no detalhe. */
const resumida = ({ notes, address, ...m }) => m;

/** Uma consulta para as missões e uma para a gente delas, na ordem dos ids. */
async function abrir(ids, autonomo, formato = verMissao) {
  if (!ids.length) return [];
  const achadas = new Map((await Missao.findAll({ where: { id: ids }, include: COM_GENTE })).map((m) => [m.id, m]));
  return ids.filter((id) => achadas.has(id)).map((id) => formato(achadas.get(id), autonomo));
}
async function pagina({ conta, autonomo }, filtros, { limite, cursor, contar }) {
  const cursos = filtros.liberadas ? (await fichaDe(conta.id)).cursos : [];
  const { linhas, ...resto } = await buscarVagas({ contaId: conta.id, posicao: autonomo, cursos }, filtros, { limite, cursor, contar });
  return { itens: (await abrir(linhas.map((l) => l.id), autonomo)).map(resumida), ...resto };
}
/** `filtros: "nenhum"` ignora o que está salvo, como em "Mais perto de você". */
export function listarVagas(quem, { limite, cursor, lotadas, filtros, ordem, ...pedidos }) {
  const f = filtros === "nenhum" ? { ...PADRAO, ...Object.fromEntries(Object.entries(pedidos).filter(([, v]) => v !== undefined)) } : filtrosDe(quem.conta, pedidos);
  return pagina(quem, { ...f, estado: lotadas ? "lotadas" : "abertas", ordem: ordem || (lotadas ? "cedo" : "perto") }, { limite, cursor });
}
/** tipo: "salva" ou "avise". Some a que já começou, a que a pessoa reservou e a de loja escondida. */
export async function listarMarcadas(quem, tipo, { limite, cursor }) {
  const { porDia, ...resto } = await pagina(quem, { ...PADRAO, estado: "todas", ordem: "cedo", lista: tipo }, { limite, cursor });
  return resto;
}
/** "Mais missões nesta loja", no detalhe. */
export const maisNaLoja = async (quem, missao, limite = 3) =>
  (await pagina(quem, { ...PADRAO, estado: "abertas", ordem: "cedo", unidade: missao.unidadeId, menos: missao.id }, { limite, contar: false })).itens;

/** Da pessoa: tudo o que ainda espera algo, os últimos 60 dias e o lugar que ela perdeu em missão que não acabou. */
async function minhas(conta) {
  const desde = new Date(agora().getTime() - BASE_DIAS * 864e5);
  const partes = await Participacao.findAll({
    attributes: ["missaoId"], raw: true, include: { model: Missao, as: "missao", attributes: [], required: true },
    where: { contaId: conta.id, [Op.or]: [
      { situacao: ["reservada", "confirmada", "presente", "analise"] },
      { situacao: "finalizada", horasOkEm: null },
      { situacao: "barrada", [Op.and]: literal("\"Participacao\".negada->>'stage' <> 'certa'") },
      { situacao: { [Op.notIn]: FORA }, "$missao.inicio_em$": { [Op.gte]: desde } },
      { situacao: "perdeu", antes: { [Op.or]: [null, { [Op.notIn]: SEM_CULPA }] }, "$missao.fim_em$": { [Op.gt]: agora() }, "$missao.cancelada_em$": null },
    ] },
    order: [[{ model: Missao, as: "missao" }, "inicioEm", "ASC"]],
  });
  return [...new Set(partes.map((p) => p.missaoId))];
}
/** O `missions` de /autonomo/base: as da pessoa, as marcadas e até 200 vagas por perto. Os outros filtros a tela aplica. */
export async function missoesDaBase({ conta, autonomo }) {
  const quem = { contaId: conta.id, posicao: autonomo };
  const [distancia, sem] = [conta.preferencias.distancia ?? "todas", { contar: false }];
  const [ids, marcadas, perto] = await Promise.all([
    minhas(conta),
    Promise.all(["salva", "avise"].map((lista) => buscarVagas(quem, { ...PADRAO, estado: "todas", ordem: "cedo", lista }, { limite: BASE_VAGAS / 2, ...sem }))),
    buscarVagas(quem, { ...PADRAO, distancia, estado: "todas", ordem: "perto" }, { limite: BASE_VAGAS, ...sem }),
  ]);
  const vagas = [...marcadas.flatMap((x) => x.linhas), ...perto.linhas].map((l) => l.id);
  const daPessoa = new Set(ids);
  const todas = await abrir([...new Set([...ids, ...vagas])], autonomo);
  return todas.map((m) => (daPessoa.has(m.id) ? m : resumida(m)));
}
