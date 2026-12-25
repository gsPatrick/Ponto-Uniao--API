/** A mensagem no formato que o iPhone entende sozinho (Declarative Web Push) e que pwa/worker.js do front lê. */
import { env } from "../../config/env.js";
import { APLICATIVO } from "./avisos.constants.js";
import { tipoDe } from "./avisos-regras.service.js";

const TELA_BLOQUEADA = /R\$|\d{3}\.?\d{3}\.?\d{3}-?\d{2}|[\dA-Z]{2}\.?[\dA-Z]{3}\.?[\dA-Z]{3}\/?[\dA-Z]{4}-?\d{2}|(?<!\d)\d{6}(?!\d)/;
/** A tela bloqueada fica à vista: frase com valor, documento ou código não sai daqui, nem se alguém a escreveu por engano. */
export const semSegredo = (texto, senao) => texto.split(/(?<=\.)\s+/).filter((f) => !TELA_BLOQUEADA.test(f)).join(" ").slice(0, 300) || senao;

export function enderecoDe(area, tipo, missaoId) {
  const caminho = tipoDe(area, tipo).caminho ?? (missaoId ? "/missoes" : "");
  return `${env.WEB_ORIGENS[0] ?? ""}/${area}${caminho}${missaoId && caminho === "/missoes" ? `?missao=${missaoId}` : ""}`;
}
export function mensagemPush({ area, tipo, titulo, texto, botao, missaoId, id }, { numero = 0, teste = false } = {}) {
  const { urgente } = tipoDe(area, tipo);
  const corpo = semSegredo(texto, "Toque para ver.");
  // O novo troca o antigo do mesmo assunto; aviso solto nunca apaga outro.
  const etiqueta = tipo === "evento" || !missaoId ? `${area}-${tipo}-${id}` : `${area}-${tipo}-${missaoId}`;
  return {
    web_push: 8030,
    notification: {
      title: semSegredo(titulo, APLICATIVO[area]), body: teste ? `${corpo} (Teste)` : corpo, lang: "pt-BR", dir: "ltr", tag: etiqueta,
      navigate: enderecoDe(area, tipo, missaoId), silent: false, ...(numero > 0 && { app_badge: String(numero) }),
    },
    ponto: { action: botao, urgent: !!urgente },
  };
}
/** `aviso`: { texto, botao }, do modelo "varios". */
export const mensagemJunta = (area, aviso, numero) => ({
  web_push: 8030,
  notification: { title: APLICATIVO[area], body: aviso.texto, lang: "pt-BR", dir: "ltr", tag: `${area}-varios`, navigate: `${env.WEB_ORIGENS[0] ?? ""}/${area}`, silent: false, ...(numero > 0 && { app_badge: String(numero) }) },
  ponto: { action: aviso.botao, urgent: false },
});
