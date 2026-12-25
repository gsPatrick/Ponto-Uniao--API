/** As 16 conquistas (WorkerProfile/badges.js) e as duas que liberam missões (lib/rules.js). */
import { regra } from "../regras.js";
import { metas } from "./metas.js";

export const GRUPOS = ["Missões", "Reputação", "Aprendizado", "Perfil"];
export const conquistas = (funcoes) => metas(regra, funcoes).map(({ group, name, text, max }) => ({ group, name, text, max }));
const n = (v) => v.toLocaleString("pt-BR"), feitas = (v) => `${n(v)} ${v === 1 ? "missão feita" : "missões feitas"}`;
/** As duas que abrem missões. `r`: as regras da versão da missão, ou as de agora. */
export const textoDoSelo = (id, r = regra) => (id === "confianca" ? `Nota ${n(r.SELO_CONFIANCA_NOTA)} ou mais e ${feitas(r.SELO_CONFIANCA_MISSOES)}` : `${n(r.SELO_PONTUAL_PCT)}% de presença e ${feitas(r.SELO_PONTUAL_MISSOES)}`);
export const selos = () => [["confianca", "Confiança"], ["pontual", "Pontual"]].map(([id, name]) => ({ id, name, text: textoDoSelo(id) }));
