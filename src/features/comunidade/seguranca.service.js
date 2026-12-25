/** Denunciar, bloquear e contestar. Quem denunciou nunca é mostrado, nem a quem recebeu nem na resposta. */
import { contar } from "../../middlewares/limite.js";
import { ComunidadeItem, ComunidadePerfil, sequelize } from "../../models/index.js";
import { conflito, invalido, naoPermitido } from "../../utils/app-error.js";
import { versaoDoConteudo } from "../conteudo/conteudos-ler.service.js";
import { consultar } from "./consultar.js";
import { pontosDe } from "./pontos.service.js";
import { ajustes, exigirLeitura, meuPerfil, sumiu } from "./situacao.service.js";
import { textoDaPessoa } from "./texto-da-pessoa.js";
import { acharPublicacao, minhaComunidade, perfilDe } from "./ver.service.js";

const POR_DIA = 20, TEXTO = 400; // trava contra robô, e não regra de negócio
const rodar = (sql, replacements, transaction) => sequelize.query(sql, { replacements, transaction });
/** O dono do que foi denunciado, se quem denuncia consegue ver aquilo. */
async function alvoDe(conta, tipo, id) {
  if (tipo === "perfil") { await perfilDe(conta, id); return { contaId: (await ComunidadePerfil.findByPk(id)).contaId, perfil: id, item: null }; }
  const i = await ComunidadeItem.findByPk(id);
  if (!i) throw sumiu();
  await acharPublicacao(conta.id, i.paiId ?? i.id);
  if (i.situacao !== "publicada") throw sumiu();
  return { contaId: i.contaId, item: id, perfil: null };
}
export async function denunciar(conta, { tipo, id, motivo, texto }) {
  await exigirLeitura(conta);
  const alvo = await alvoDe(conta, tipo, id), c = await ajustes();
  if (alvo.contaId === conta.id) throw naoPermitido("comunidade-seu", "Isto é seu. Você pode apagar.");
  if (!c.motivos.some((m) => m.id === motivo && m.ligado)) throw invalido("dado-invalido", "Escolha o motivo.", { campo: "motivo" });
  await contar(`denuncias:${conta.id}`, POR_DIA, 86400, "Você já mandou muitas denúncias hoje. Fale com o suporte.");
  // O que a pessoa conta à equipe pode ter nome e telefone: só tira o que não se vê.
  const relato = String(texto).trim().slice(0, TEXTO);
  await sequelize.transaction(async (transaction) => {
    const i = alvo.item && await ComunidadeItem.findByPk(alvo.item, { lock: true, transaction });
    if (alvo.item && !i) throw sumiu();
    await rodar("INSERT INTO comunidade_denuncias (conta_id, item_id, perfil_id, motivo, texto, conteudo_versao) VALUES (:eu, :item, :perfil, :motivo, :relato, :versao) ON CONFLICT DO NOTHING", { eu: conta.id, ...alvo, motivo, relato, versao: await versaoDoConteudo(transaction) }, transaction);
    if (i?.situacao !== "publicada") return;
    const [{ n }] = await consultar("SELECT count(*)::int AS n FROM comunidade_denuncias WHERE item_id = :item AND situacao = 'aberta'", alvo, transaction);
    if (n >= c.limites.denunciasParaEsconder) await i.update({ situacao: "analise" }, { transaction });
  });
}
/** Vale para os dois lados: um não vê nem comenta o que é do outro. Quem foi bloqueado não é avisado. */
export async function bloquear(conta, id, sim) {
  const alvo = sim ? (await perfilDe(conta, id), await ComunidadePerfil.findByPk(id)) : await ComunidadePerfil.findByPk(id);
  if (!alvo) throw sumiu();
  if (alvo.contaId === conta.id) throw naoPermitido("comunidade-seu", "Este perfil é o seu.");
  await rodar(sim ? "INSERT INTO comunidade_bloqueios (conta_id, alvo_id) VALUES (:eu, :alvo) ON CONFLICT DO NOTHING" : "DELETE FROM comunidade_bloqueios WHERE conta_id = :eu AND alvo_id = :alvo", { eu: conta.id, alvo: alvo.contaId });
  return minhaComunidade(conta);
}
/** Uma vez por decisão. Sem `id`, contesta o perfil que a equipe deixou só para ler. */
export async function contestar(conta, { id, texto }) {
  const limpo = textoDaPessoa(texto, { campo: "texto", max: TEXTO, min: 10 });
  const alvo = id ? await ComunidadeItem.findOne({ where: { id, contaId: conta.id, situacao: "retirada" } }) : await meuPerfil(conta.id);
  if (!alvo || (!id && alvo.situacao !== "parado")) throw naoPermitido("comunidade-nada", "Não há decisão para contestar.");
  const [linhas] = await rodar(`INSERT INTO comunidade_contestacoes (${id ? "item_id" : "perfil_id"}, texto) VALUES (:alvo, :limpo) ON CONFLICT DO NOTHING RETURNING id`, { alvo: alvo.id, limpo });
  if (!linhas.length) throw conflito("comunidade-ja-contestou", "A equipe já recebeu este pedido.");
  return minhaComunidade(conta);
}
/** A cópia de "Baixar meus dados". Denúncia que fizeram contra a pessoa não entra: é de quem denunciou. */
export async function copiaDaComunidade(contaId) {
  const p = await meuPerfil(contaId);
  const [itens, dados, recebidos, denuncias, bloqueadas] = await Promise.all([
    consultar("SELECT texto, assunto, pai_id IS NOT NULL AS comentario, arquivo_id IS NOT NULL AS foto, situacao, motivo, criado_em AS em FROM comunidade_itens WHERE conta_id = :contaId ORDER BY criado_em", { contaId }),
    consultar("SELECT count(*)::int AS n FROM comunidade_pontos WHERE conta_id = :contaId", { contaId }), pontosDe([contaId]),
    consultar("SELECT motivo, texto, situacao, em FROM comunidade_denuncias WHERE conta_id = :contaId ORDER BY em", { contaId }),
    consultar("SELECT count(*)::int AS n FROM comunidade_bloqueios WHERE conta_id = :contaId", { contaId }),
  ]);
  return { perfil: p && { nome: p.nome, lugar: p.lugar, apresentacao: p.apresentacao, mostra: p.mostra, situacao: p.situacao }, itens, pontosDados: dados[0].n, pontosRecebidos: recebidos.get(contaId) ?? 0, denunciasFeitas: denuncias, pessoasBloqueadas: bloqueadas[0].n };
}
