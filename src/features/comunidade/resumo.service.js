/** O bloco da Comunidade no Início. Mesmo formato de communitySummary, em services/community.js do front. */
import { regrasParaMostrar } from "../regras/regras.service.js";
import { consultar } from "./consultar.js";
import { pontosDe, pontosNovos } from "./pontos.service.js";
import { meuPerfil, situacaoDe } from "./situacao.service.js";
import { APARECE, DE, publicacoesDosOutros } from "./ver.service.js";

const RECENTES = 2;
const vazio = (extra) => ({ ligada: true, pode: "ler", dentro: false, pontos: 0, pontosNovos: 0, respostasNovas: 0, recentes: [], ...extra });
/** Comentários de outras pessoas nas minhas publicações, desde a última visita. */
const respostas = async (eu, visto) => (await consultar(`SELECT count(*)::int AS n ${DE} JOIN comunidade_itens pai ON pai.id = i.pai_id
  WHERE pai.conta_id = :eu AND pai.situacao = 'publicada' AND i.conta_id <> :eu AND i.situacao = 'publicada' AND i.publicado_em > :visto AND ${APARECE}`, { eu, visto }))[0].n;
export async function resumo(conta) {
  const [{ valores }, s, p] = await Promise.all([regrasParaMostrar(), situacaoDe(conta), meuPerfil(conta.id)]);
  if (!valores.COMUNIDADE_LIGADA || s.pode === "nada") return vazio({ ligada: false });
  const dentro = !!p && p.situacao !== "fora", recentes = await publicacoesDosOutros(conta.id, RECENTES);
  const pode = p?.situacao === "parado" ? "ler" : s.pode;
  if (!dentro) return vazio({ pode, recentes });
  const [soma, novos, respostasNovas] = await Promise.all([pontosDe([conta.id]), pontosNovos(conta.id), respostas(conta.id, p.vistoEm)]);
  return { ligada: true, pode, dentro, pontos: soma.get(conta.id) ?? 0, pontosNovos: novos.n, respostasNovas, recentes };
}
