import { QueryTypes } from "sequelize";
import { SESSAO_DIAS } from "../../config/regras.js";
import { sequelize } from "../../models/index.js";
import { chavePublica, enviarPush } from "../../providers/push/index.js";
import { daqui } from "../../utils/relogio.js";
import { AREA } from "./avisos.constants.js";
import { contarNovos } from "./avisos-lista.service.js";
import { mensagemJunta, mensagemPush } from "./avisos-mensagem.service.js";
import { tipoDe } from "./avisos-regras.service.js";
import { botaoDe, montarCom } from "./avisos-textos.service.js";
import { conteudoAtual } from "../conteudo/conteudo-atual.service.js";

const FALTOU = "faltou:", UMA_HORA = 3600;
/** Só aparelho com a sessão aberta: quem saiu da conta não recebe mais nada. */
const aparelhosDe = (contaId) => sequelize.query(`SELECT i.id, i.endpoint, i.p256dh, i.auth, coalesce(s.preferencias->>'numero', 'true') = 'true' AS numero
  FROM inscricoes i JOIN sessoes s ON s.id = i.sessao_id WHERE i.conta_id = :contaId AND s.encerrada_em IS NULL AND s.ultimo_acesso > :desde`, { replacements: { contaId, desde: daqui({ dias: -SESSAO_DIAS }) }, type: QueryTypes.SELECT });

/**
 * Lê tudo o que precisa, uma coisa por vez, e devolve o envio, que não vai mais ao banco: a rede demora, e a conexão ficaria presa.
 * { dispensada } ou { enviar }, que devolve { dispensada?, faltou, sumiram }.
 */
export async function porPush({ conta, gestor, avisos, juntar }) {
  if (!chavePublica()) return { dispensada: "Avisos no aparelho desligados." };
  const aparelhos = await aparelhosDe(conta.id);
  if (!aparelhos.length) return { dispensada: "Nenhum aparelho ligado." };
  const area = AREA[conta.tipo], numero = await contarNovos(conta, gestor, { umaConexao: true });
  const junto = juntar && montarCom("varios", { quantos: avisos.length }, (await conteudoAtual()).avisos), botoes = new Map();
  if (!juntar) for (const a of avisos) botoes.set(a.id, await botaoDe(area, a.evento));
  return { enviar: () => mandar({ area, aparelhos, avisos, numero, junto, botoes }) };
}
async function mandar({ area, aparelhos, avisos, numero, junto, botoes }) {
  // Na segunda tentativa, só os aparelhos em que faltou: o que já recebeu não recebe de novo.
  const antes = new Map(avisos.filter((a) => a.erro.startsWith(FALTOU)).map((a) => [a.id, a.erro.slice(FALTOU.length).split(",")]));
  const faltou = new Map(), sumiram = [];
  const falhou = (a, aparelho) => faltou.set(a.id, [...(faltou.get(a.id) ?? []), aparelho.id]);
  await Promise.all(aparelhos.map(async (aparelho) => {
    const seus = avisos.filter((a) => antes.get(a.id)?.includes(aparelho.id) ?? true);
    const n = aparelho.numero ? numero : 0;
    const envios = junto && seus.length ? [[seus, mensagemJunta(area, junto, n)]]
      : seus.map((a) => [[a], mensagemPush({ area, tipo: a.evento.tipo, titulo: a.evento.titulo, texto: a.evento.texto, botao: botoes.get(a.id), missaoId: a.evento.missaoId, id: a.evento.id }, { numero: n }), tipoDe(area, a.evento.tipo).horas]);
    for (const [quais, mensagem, horas] of envios) {
      const r = await enviarPush(aparelho, mensagem, horas && { ttl: UMA_HORA });
      if (r === "sumiu") { sumiram.push(aparelho.id); return; }
      if (r === "falhou") quais.forEach((a) => falhou(a, aparelho));
    }
  }));
  if (sumiram.length === aparelhos.length) return { dispensada: "Nenhum aparelho ligado.", sumiram };
  return { sumiram, faltou: new Map([...faltou].map(([id, ids]) => [id, `${FALTOU}${ids}`])) };
}
