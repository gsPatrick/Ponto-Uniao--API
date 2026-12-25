import { sequelize } from "../../models/index.js";
import { agora } from "../../utils/relogio.js";
import { diaEm } from "../../utils/tempo.js";
import { conteudoAtual } from "../conteudo/conteudo-atual.service.js";

const LISTA = { frase: "frases", versiculo: "versiculos" };
export const vidaDe = (conta) => ({ tipo: "frase", salvas: [], ...conta.preferencias.vida });
/** Mesma conta de WorkerLife.js no front: o dia, em número, escolhe a posição da lista. */
export const doDia = (lista, dia) => lista[Math.round(Date.parse(`${dia}T00:00:00Z`) / 864e5) % lista.length];

export async function hoje({ conta }) {
  const conteudo = await conteudoAtual();
  const vida = vidaDe(conta);
  const dia = diaEm(agora());
  const todos = new Map([...conteudo.frases, ...conteudo.versiculos].map((t) => [t.id, t]));
  return { dia, ...vida, texto: LISTA[vida.tipo] ? doDia(conteudo[LISTA[vida.tipo]], dia) : null, guardadas: vida.salvas.map((id) => todos.get(id)).filter(Boolean) };
}
/** Junta no banco: guardar uma frase em um aparelho não desfaz a escolha feita em outro. */
export async function salvar({ conta }, mudancas) {
  const { frases, versiculos } = await conteudoAtual();
  const existem = new Set([...frases, ...versiculos].map((t) => t.id));
  const novas = { ...mudancas, ...(mudancas.salvas && { salvas: [...new Set(mudancas.salvas)].filter((id) => existem.has(id)) }) };
  await sequelize.query("UPDATE contas SET preferencias = preferencias || jsonb_build_object('vida', coalesce(preferencias->'vida', '{}'::jsonb) || CAST(:novas AS jsonb)), atualizado_em = now() WHERE id = :id", { replacements: { novas: JSON.stringify(novas), id: conta.id } });
  return vidaDe(await conta.reload());
}
