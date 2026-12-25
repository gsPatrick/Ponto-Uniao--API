/** O sino inteiro: os avisos guardados e o que as missões pedem agora. */
import { AvisoLido } from "../../models/index.js";
import { lerMarca, marcar } from "../../utils/cursor.js";
import { agora } from "../../utils/relogio.js";
import { AREA } from "./avisos.constants.js";
import { contarEventos, eventosDe, lidosDe } from "./avisos-eventos.service.js";
import { pendenciasAutonomo } from "./avisos-pendencias-autonomo.service.js";
import { pendenciasEmpresa } from "./avisos-pendencias-empresa.service.js";
import { comPadroes } from "./avisos-regras.service.js";

const ler = (cursor) => { const m = lerMarca(cursor, ([em, id]) => Number.isInteger(em) && /^[0-9a-f-]{36}$/.test(id)); return m && { em: new Date(m[0]), id: m[1] }; };
const pendencias = (conta, gestor, prefs) => (AREA[conta.tipo] === "autonomo" ? pendenciasAutonomo(conta, prefs) : gestor ? pendenciasEmpresa(gestor, prefs) : []);

export async function listar(conta, gestor, { limite, cursor }) {
  const antes = ler(cursor);
  const prefs = comPadroes(conta.preferencias);
  if (!prefs.canalApp) return { itens: [], proximo: null, total: 0, novos: 0 };
  // As pendências vêm todas na primeira página: são poucas e são o que a pessoa precisa resolver.
  const [{ itens, proximo }, conta_, agoraPede, lidos] = await Promise.all([eventosDe(conta, gestor, { limite, antes }), contarEventos(conta, gestor), pendencias(conta, gestor, prefs), lidosDe(conta.id)]);
  const visto = new Set(lidos);
  const comLido = (x) => ({ ...x, lido: visto.has(x.id) });
  return {
    itens: [...itens, ...(antes ? [] : agoraPede)].map(comLido), proximo: proximo && marcar([proximo.em.getTime(), proximo.id]),
    total: conta_.total + agoraPede.length, novos: conta_.novos + agoraPede.filter((x) => !visto.has(x.id)).length,
  };
}
/** O número do sino, sem a lista. */
export async function contarNovos(conta, gestor) {
  const prefs = comPadroes(conta.preferencias);
  if (!prefs.canalApp) return 0;
  const [n, agoraPede] = await Promise.all([contarEventos(conta, gestor), pendencias(conta, gestor, prefs)]);
  const visto = new Set(agoraPede.length ? await lidosDe(conta.id) : []);
  return n.novos + agoraPede.filter((x) => !visto.has(x.id)).length;
}
/** A tela manda a lista do que mostrou. Repetir não muda nada. */
export async function marcarLidos(conta, gestor, ids) {
  await AvisoLido.bulkCreate([...new Set(ids)].map((chave) => ({ contaId: conta.id, chave, em: agora() })), { ignoreDuplicates: true });
  return { novos: await contarNovos(conta, gestor) };
}
