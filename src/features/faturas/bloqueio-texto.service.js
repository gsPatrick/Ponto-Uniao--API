/** O que dizer a uma empresa bloqueada. Um texto só, para publicar, para a prévia, para o encerramento e para o painel. Os textos são da chave `bloqueio`. */
import { agora } from "../../utils/relogio.js";
import { diaEm } from "../../utils/tempo.js";
import { semAcusacao } from "../avisos/avisos-textos.service.js";
import { conteudoAgora, conteudoDe } from "../conteudo/conteudos-ler.service.js";
import { consulta } from "./faturas-lista.service.js";

const PAGAR = "/empresa/faturas?aba=fatura", SUPORTE = "/empresa/configuracoes?topico=ajuda";
const comPonto = (t) => (!t || /[.!?]$/.test(t) ? t : `${t}.`);
/**
 * Pagar só é a saída quando o bloqueio foi automático, por dívida. No da equipe, a fatura vencida vem à parte, sem prometer que pagar libera.
 * { divida, vencida, texto, caminho }
 */
export async function textoBloqueio(empresa, transaction) {
  const vencida = (await consulta("SELECT 1 AS sim FROM faturas WHERE empresa_id = :id AND situacao = 'aberta' AND vencimento < :hoje LIMIT 1", { id: empresa.id, hoje: diaEm(agora()) }, transaction)).length > 0;
  const porDivida = empresa.bloqueioOrigem === "divida";
  // O texto do dia em que o bloqueio nasceu. O que acusa não sai, nem que a equipe tenha escrito.
  const t = empresa.bloqueioVersao ? await conteudoDe("bloqueio", empresa.bloqueioVersao, transaction) : (await conteudoAgora("bloqueio", transaction)).valor;
  if (porDivida && vencida) return { divida: true, vencida, texto: t.divida, caminho: PAGAR };
  const escrito = porDivida ? "" : semAcusacao(comPonto(empresa.motivo?.trim() ?? "")), motivo = escrito && t.motivo.replace("{texto}", () => escrito);
  return { divida: false, vencida, texto: [t.equipe.replace("{motivo}", () => motivo), vencida && t.vencida].filter(Boolean).join(" ").replace(/\s{2,}/g, " ").trim(), caminho: SUPORTE };
}
