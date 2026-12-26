/** As missões que a loja vê: abas, detalhe, código e o que entra em /empresa/base. */
import { filtroUnidade } from "../../middlewares/perfil.js";
import { Missao } from "../../models/index.js";
import { naoPermitido } from "../../utils/app-error.js";
import { lerMarca, marcar } from "../../utils/cursor.js";
import { reais } from "../../utils/horas.js";
import { agora } from "../../utils/relogio.js";
import { decifrarTexto } from "../../utils/cripto.js";
import { diaEm, somarDias } from "../../utils/tempo.js";
import { lerParaEmpresa } from "../participacao/missao-ler.service.js";
import { COM_GENTE, dentro } from "../participacao/participacao.service.js";
import { conferirDona, paraGestor, semSaida } from "./agir.service.js";
import { BASE_DIAS_ANTES, BASE_DIAS_DEPOIS } from "./empresa-missoes.constants.js";
import { ABA, COM_VAGA, consultar } from "./situacao-sql.service.js";

/** Os modelos inteiros, na ordem dos ids, para a planilha. */
export async function abrir(ids) {
  if (!ids.length) return [];
  const achadas = new Map((await Missao.findAll({ where: { id: ids }, include: COM_GENTE })).map((m) => [m.id, m]));
  return ids.filter((id) => achadas.has(id)).map((id) => achadas.get(id));
}
const ehMarca = ([quando, id]) => !Number.isNaN(Date.parse(quando)) && /^[0-9a-f-]{36}$/.test(id);

/**
 * { itens, proximo, total, numeros: { seats, taken, value }, conferir, meses }
 * `inteiras`: com o recado e o endereço, como em /empresa/base.
 * `numeros` soma a lista inteira, não só a página. `conferir` e `meses` alimentam a aba e o filtro de mês.
 */
export async function listarMissoes(gestor, { aba, comVaga, unidade, limite, cursor, pagina, inteiras = false, ...filtros }) {
  const alcance = filtroUnidade(gestor, unidade);
  const depois = pagina ? null : lerMarca(cursor, ehMarca);
  const [sinal, ordem] = aba === "encerradas" ? ["<", "DESC"] : [">", "ASC"];
  const onde = `${ABA[aba]}${comVaga ? ` AND ${COM_VAGA}` : ""}`;
  const { dia, mes, ...daTela } = filtros;
  const [linhas, [soma], [conta], meses] = await Promise.all([
    consultar(alcance, filtros, `SELECT id, inicio_em FROM lista WHERE ${onde} ${depois ? `AND (inicio_em, id) ${sinal} (CAST(:quando AS timestamptz), CAST(:ultima AS uuid))` : ""} ORDER BY inicio_em ${ordem}, id ${ordem} LIMIT :mais OFFSET :pula`, { pula: pagina ? (pagina - 1) * limite : 0, quando: depois?.[0], ultima: depois?.[1], mais: limite + 1 }),
    consultar(alcance, filtros, `SELECT count(*)::int AS total, coalesce(sum(vagas), 0)::int AS seats, coalesce(sum(gente), 0)::int AS taken, coalesce(sum(custo), 0)::bigint AS centavos FROM lista WHERE ${onde}`),
    consultar(alcance, daTela, `SELECT count(*)::int AS n FROM lista WHERE ${ABA.conferir}`),
    consultar(filtroUnidade(gestor), {}, `SELECT DISTINCT to_char(dia, 'YYYY-MM') AS mes FROM lista WHERE ${ABA.encerradas} ORDER BY mes DESC`),
  ]);
  const daPagina = linhas.slice(0, limite);
  const fim = daPagina.at(-1);
  return {
    itens: (await lerParaEmpresa(daPagina.map((l) => l.id))).map((m) => paraGestor(m, gestor, { resumida: !inteiras })),
    proximo: linhas.length > limite ? marcar([new Date(fim.inicio_em).toISOString(), fim.id]) : null,
    total: soma.total, numeros: { seats: soma.seats, taken: soma.taken, value: reais(soma.centavos) }, conferir: conta.n, meses: meses.map((l) => l.mes),
  };
}
/** Os dias, de hoje em diante, que já têm missão: os pontos do calendário de Publicar. */
export async function diasComMissao(gestor, unidade) {
  const linhas = await consultar(filtroUnidade(gestor, unidade), {}, "SELECT DISTINCT dia::text AS dia FROM lista WHERE NOT cancelada AND dia >= CAST(:hoje AS date) ORDER BY 1", { hoje: diaEm(agora()) });
  return { dias: linhas.map((l) => l.dia) };
}
/** Os ids de uma aba inteira, para a planilha. */
export const idsDaAba = async (gestor, aba, { unidade, ...filtros }) =>
  (await consultar(filtroUnidade(gestor, unidade), filtros, `SELECT id FROM lista WHERE ${ABA[aba]} ORDER BY inicio_em DESC, id DESC`)).map((l) => l.id);

/**
 * O `missions` de /empresa/base: hoje e os próximos 14 dias, tudo o que espera resposta, mesmo antigo, e os últimos 60 dias.
 * `gestor` é o req.gestor: o alcance e o papel dele valem aqui também.
 */
export async function missoesDaBase(gestor) {
  const hoje = diaEm(agora());
  const linhas = await consultar(filtroUnidade(gestor), {}, `SELECT id FROM lista WHERE conferir OR NOT encerrada AND inicio_em <= :agora OR dia BETWEEN CAST(:de AS date) AND CAST(:ate AS date) ORDER BY inicio_em, id`, { de: somarDias(hoje, -BASE_DIAS_ANTES), ate: somarDias(hoje, BASE_DIAS_DEPOIS) });
  return (await lerParaEmpresa(linhas.map((l) => l.id))).map((m) => paraGestor(m, gestor));
}
async function achar(gestor, id) {
  const missao = await Missao.findByPk(id, { include: COM_GENTE });
  conferirDona(gestor, missao);
  return missao;
}
export const verMissao = async (gestor, id) => paraGestor(await achar(gestor, id), gestor);
/** `code` é também o conteúdo do QR Code, que a tela desenha. Só enquanto há quem possa entrar ou sair. */
export async function verCodigo(gestor, id) {
  const m = await achar(gestor, id);
  const naLoja = dentro(m).some((p) => p.situacao === "presente" && !semSaida(m, p, agora()));
  if (m.canceladaEm || (m.fimEm <= agora() && !naLoja)) throw naoPermitido("codigo-encerrado", "Esta missão terminou. O código não vale mais.");
  return { code: decifrarTexto(m.codigoCifrado) };
}
