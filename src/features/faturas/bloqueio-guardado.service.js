/** Desativar não apaga o bloqueio. Reativar devolve a empresa ao estado de antes. Chamar com a empresa travada. */
import { temVencida } from "./bloqueio.service.js";

/** O que gravar junto ao desativar. */
export const guardarBloqueio = (e) => (e.situacao === "bloqueada" ? { bloqueioOrigem: e.bloqueioOrigem ?? "equipe", bloqueioMotivo: e.motivo } : { bloqueioOrigem: null, bloqueioMotivo: "", bloqueioVersao: null }); // a versão do texto fica com o bloqueio
/** Como a empresa volta. O bloqueio da equipe volta sempre; o de dívida, só se ainda houver fatura vencida. */
export async function voltarAoBloqueio(e, transaction) {
  const volta = e.bloqueioOrigem && (e.bloqueioOrigem !== "divida" || await temVencida(e.id, transaction));
  return volta ? { situacao: "bloqueada", motivo: e.bloqueioMotivo, bloqueioMotivo: "" } : { situacao: "ativa", motivo: "", bloqueioOrigem: null, bloqueioMotivo: "", bloqueioVersao: null };
}
