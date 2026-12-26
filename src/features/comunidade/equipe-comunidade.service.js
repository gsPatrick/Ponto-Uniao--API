/** A fila da equipe: o que espera aprovação, o que foi denunciado e o que a pessoa contestou. Cada decisão tem motivo, fica na auditoria e avisa sem acusar. */
import { Auditoria, ComunidadeItem, ComunidadePerfil, sequelize } from "../../models/index.js";
import { naoExiste, naoPermitido } from "../../utils/app-error.js";
import { contem, palavras, semAcentoSql } from "../../utils/busca.js";
import { agora } from "../../utils/relogio.js";
import { emPartes } from "../../utils/paginar.js";
import { avisar } from "../avisos/avisar.service.js";
import { fotosParaEquipe } from "../fotos/foto-endereco.service.js";
import { conteudoDe } from "./participar.service.js";
import { consultar } from "./consultar.js";

const DENUNCIAS = (campo, de) => `(SELECT coalesce(json_agg(json_build_object('motivo', d.motivo, 'texto', d.texto, 'em', d.em) ORDER BY d.em), '[]') FROM comunidade_denuncias d WHERE d.${campo} = ${de}.id AND d.situacao = 'aberta')`;
const CONTESTACAO = (campo, de) => `(SELECT json_build_object('id', x.id, 'texto', x.texto, 'em', x.em) FROM comunidade_contestacoes x WHERE x.${campo} = ${de}.id AND x.situacao = 'aberta')`;
/** Quando a equipe parou o perfil. A linha dele também muda quando a pessoa visita a Comunidade, e por isso não serve. */
const PAROU = "coalesce((SELECT max(u.em) FROM auditoria u WHERE u.alvo = p.id::text AND u.acao = 'comunidade.perfil-parar'), p.criado_em)";
const TODOS = `SELECT 'item' AS tipo, i.id, i.pai_id AS pai, i.texto, i.assunto, i.arquivo_id IS NOT NULL AS foto, i.situacao, i.motivo, i.criado_em AS em, i.atualizado_em AS mudou, p.id AS perfil, p.nome, i.conta_id AS conta, ${DENUNCIAS("item_id", "i")} AS denuncias, ${CONTESTACAO("item_id", "i")} AS contestacao
    FROM comunidade_itens i JOIN comunidade_perfis p ON p.conta_id = i.conta_id
  UNION ALL SELECT 'perfil', p.id, NULL, p.apresentacao, '', false, p.situacao, p.motivo, p.criado_em, ${PAROU}, p.id, p.nome, p.conta_id, ${DENUNCIAS("perfil_id", "p")}, ${CONTESTACAO("perfil_id", "p")} FROM comunidade_perfis p`;
const FILTRO = { analise: "t.tipo = 'item' AND t.situacao = 'analise'", denuncias: "json_array_length(t.denuncias) > 0", contestacoes: "t.contestacao IS NOT NULL", retiradas: "t.situacao IN ('retirada','parado')" };
FILTRO.todos = `(${FILTRO.analise} OR ${FILTRO.denuncias} OR ${FILTRO.contestacoes})`;
FILTRO.fora = `(${FILTRO.retiradas} AND NOT ${FILTRO.todos})`;
/** Para decidir: o mais denunciado primeiro, depois o mais antigo. Fora do ar: o que saiu por último primeiro. Os outros filtros: os mais antigos primeiro. */
const ORDEM = { todos: "json_array_length(t.denuncias) DESC, t.em, t.id", fora: "t.mudou DESC, t.id" };
/** `rosto`: a foto da pessoa, que não é a da publicação. `saiuEm`: só no que está fora do ar. `quantos` conta todos os filtros, com a mesma busca. */
export async function fila({ filtro, busca, limite, cursor }) {
  const valores = { limite, cursor };
  const acha = palavras(busca).map((p, i) => { valores[`p${i}`] = contem(p); return `AND ${semAcentoSql("t.nome || ' ' || t.texto")} LIKE :p${i}`; }).join(" "), de = `FROM (${TODOS}) t WHERE true ${acha}`;
  const [linhas, [quantos]] = await Promise.all([
    consultar(`SELECT t.* ${de} AND ${FILTRO[filtro]} ORDER BY ${ORDEM[filtro] ?? "t.em, t.id"} LIMIT :limite OFFSET :cursor`, valores),
    consultar(`SELECT ${Object.entries(FILTRO).map(([k, sql]) => `count(*) FILTER (WHERE ${sql})::int AS ${k}`).join(", ")} ${de}`, valores),
  ]);
  const rostos = await fotosParaEquipe(linhas.map((l) => l.conta));
  return { ...emPartes(linhas.map(({ perfil, nome, conta, foto, mudou, ...l }) => ({ ...l, foto: foto ? `/v1/equipe/comunidade/itens/${l.id}/foto` : "", rosto: rostos.get(conta) ?? "", saiuEm: ["retirada", "parado"].includes(l.situacao) ? mudou : null, de: { id: conta, perfil, nome } })), quantos[filtro], { limite, cursor }), quantos };
}
const fechar = (campo, id, situacao, transaction) => sequelize.query(`UPDATE comunidade_denuncias SET situacao = :situacao WHERE ${campo} = :id AND situacao = 'aberta'`, { replacements: { id, situacao }, transaction });
/** Responde à contestação aberta, se houver. Decidir sem responder deixaria a pessoa esperando. */
const responder = async (campo, id, situacao, resposta, transaction) => (await sequelize.query(`UPDATE comunidade_contestacoes SET situacao = :situacao, resposta = :resposta WHERE ${campo} = :id AND situacao = 'aberta' RETURNING id`, { replacements: { id, situacao, resposta }, transaction }))[0].length > 0;
const anotar = (equipe, acao, alvo, detalhe, ip, transaction) => Auditoria.create({ contaId: equipe.id, acao: `comunidade.${acao}`, alvo, detalhe, ip }, { transaction });
/** publicar aprova, mantém ou devolve; retirar tira e guarda, para a pessoa poder contestar. `limitar`: na mesma decisão, a pessoa passa a só ler. Vale tudo, ou nada. */
export const decidirItem = (equipe, id, { decisao, motivo, limitar }, ip) => sequelize.transaction(async (transaction) => {
  const i = await ComunidadeItem.findByPk(id, { lock: true, transaction });
  if (!i) throw naoExiste("Não encontramos esta publicação.");
  const antes = i.situacao, sai = decisao === "retirar", depois = sai ? "retirada" : "publicada";
  await fechar("item_id", id, sai ? "procede" : "nao-procede", transaction);
  const contestou = await responder("item_id", id, sai ? "negada" : "aceita", motivo, transaction);
  if (antes === depois && !contestou && decisao === "retirar") throw naoPermitido("ja-decidido", "Isto já saiu da Comunidade.");
  await i.update({ situacao: depois, motivo: sai ? motivo : "", ...(!sai && !i.publicadoEm && { publicadoEm: agora() }) }, { transaction });
  await anotar(equipe, decisao, id, { antes, motivo }, ip, transaction);
  const modelo = sai ? (contestou ? "comunidade-contestacao" : "comunidade-retirada") : antes === "retirada" ? "comunidade-voltou" : antes === "analise" && !i.paiId ? "comunidade-publicada" : "";
  if (modelo) await avisar({ conta: i.contaId, modelo }, transaction);
  if (!limitar) return { id, situacao: depois, motivo: i.motivo };
  const p = await ComunidadePerfil.findOne({ where: { contaId: i.contaId }, transaction });
  return { id, situacao: depois, motivo: i.motivo, perfil: p.situacao === "parado" ? { id: p.id, situacao: p.situacao, motivo: p.motivo } : await mudarPerfil(equipe, p.id, { decisao: "parar", motivo }, ip, transaction) };
});
/** parar: a pessoa só lê, e o que ela publicou some enquanto durar. */
export const decidirPerfil = (equipe, id, dados, ip) => sequelize.transaction((transaction) => mudarPerfil(equipe, id, dados, ip, transaction));
async function mudarPerfil(equipe, id, { decisao, motivo }, ip, transaction) {
  const p = await ComunidadePerfil.findByPk(id, { lock: true, transaction });
  if (!p) throw naoExiste("Não encontramos este perfil.");
  const antes = p.situacao, para = decisao === "parar";
  await fechar("perfil_id", id, para ? "procede" : "nao-procede", transaction);
  const contestou = await responder("perfil_id", id, para ? "negada" : "aceita", motivo, transaction);
  if (para && antes === "parado" && !contestou) throw naoPermitido("ja-decidido", "Este perfil já está só para ler.");
  if (para) await p.update({ situacao: "parado", motivo }, { transaction });
  else if (antes === "parado") {
    await p.update({ situacao: "ativo", motivo: "" }, { transaction });
    await sequelize.query("DELETE FROM comunidade_contestacoes WHERE perfil_id = :id", { replacements: { id }, transaction }); // se parar de novo, dá para contestar de novo
  }
  await anotar(equipe, `perfil-${decisao}`, id, { antes, motivo }, ip, transaction);
  const modelo = para ? (contestou ? "comunidade-contestacao" : "comunidade-parada") : antes === "parado" ? "comunidade-liberada" : "";
  if (modelo) await avisar({ conta: p.contaId, modelo }, transaction);
  return { id, situacao: p.situacao, motivo: p.motivo };
}
export const fotoDoItem = async (id) => conteudoDe({ id: (await ComunidadeItem.findByPk(id))?.arquivoId });
