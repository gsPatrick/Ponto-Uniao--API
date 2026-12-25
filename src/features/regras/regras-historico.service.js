/** Regra, valor antes, valor depois, quem, quando e por quê. A chave Pix aparece escondida; o valor inteiro fica guardado na versão. */
import { QueryTypes } from "sequelize";
import { regrasDe } from "../../config/regras-versoes.js";
import { sequelize } from "../../models/index.js";
import { carregarRegras } from "../../models/RegraVersao.js";
import { naoExiste } from "../../utils/app-error.js";
import { ORDEM } from "../../utils/regras-diferencas.js";
import { emPartes } from "../../utils/paginar.js";
import { esconderChave } from "../../utils/pix.js";
import { CATALOGO, NOME_DE, NOME_DO_CAMPO } from "./regras.constants.js";

const VALE_DE = { FUNCOES: "missao", RECEBER: "recarga" };
export function mudancaTela({ regra, item, antes, depois }) {
  const c = CATALOGO[regra], esconde = regra === "RECEBER" && item === "chave";
  const nome = regra === "FUNCOES" ? `${NOME_DE.FUNCOES}: ${item === ORDEM ? "ordem da lista" : (depois ?? antes).nome}` : regra === "RECEBER" ? `${NOME_DE.RECEBER}: ${NOME_DO_CAMPO[item] ?? item}` : c?.nome ?? regra;
  return { regra, ...(item && { item }), nome, unidade: c?.unidade ?? "", vale: c?.vale ?? VALE_DE[regra] ?? "agora", antes: esconde ? esconderChave(antes) : antes, depois: esconde ? esconderChave(depois) : depois };
}
const versaoTela = (v) => ({ versao: v.versao, em: v.em, por: { id: v.por, nome: v.por_nome }, motivo: v.motivo, mudancas: v.mudancas.map(mudancaTela) });

/** Da mais nova para a mais velha. `regra`: só as versões que mudaram ela, e só a linha dela. */
export async function historicoDeRegras({ regra, quem, de, ate, limite = 20, cursor = 0 } = {}) {
  const onde = [regra && "mudancas @> jsonb_build_array(jsonb_build_object('regra', :regra::text))", quem && "por = :quem", de && "(em AT TIME ZONE 'America/Sao_Paulo')::date >= :de", ate && "(em AT TIME ZONE 'America/Sao_Paulo')::date <= :ate"].filter(Boolean);
  const linhas = await sequelize.query(`SELECT versao, em, por, por_nome, motivo, mudancas, count(*) OVER ()::int AS total FROM regras_versoes ${onde.length ? `WHERE ${onde.join(" AND ")}` : ""} ORDER BY versao DESC LIMIT :limite OFFSET :cursor`,
    { replacements: { regra, quem, de, ate, limite, cursor }, type: QueryTypes.SELECT });
  return emPartes(linhas.map((v) => ({ ...versaoTela(v), ...(regra && { mudancas: v.mudancas.filter((m) => m.regra === regra).map(mudancaTela) }) })), linhas[0]?.total ?? 0, { limite, cursor });
}
/** Uma versão inteira, para comparar ou voltar a ela. */
export async function verVersao(versao) {
  const [v] = await sequelize.query("SELECT versao, em, por, por_nome, motivo, mudancas FROM regras_versoes WHERE versao = :versao", { replacements: { versao }, type: QueryTypes.SELECT });
  if (!v) throw naoExiste("Esta versão das regras não existe.");
  await carregarRegras([versao]);
  const { RECEBER, ...valores } = regrasDe(versao);
  return { ...versaoTela(v), valores: { ...valores, RECEBER: { ...RECEBER, chave: esconderChave(RECEBER.chave) } } };
}
