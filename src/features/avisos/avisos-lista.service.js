/** O sino inteiro: os avisos guardados e o que as missões pedem agora. Com o sino desligado, só os obrigatórios. */
import { AvisoLido } from "../../models/index.js";
import { lerMarca, marcar } from "../../utils/cursor.js";
import { emFila, juntas } from "../../utils/em-fila.js";
import { agora } from "../../utils/relogio.js";
import { AREA } from "./avisos.constants.js";
import { contarEventos, eventosDe, lidosDe } from "./avisos-eventos.service.js";
import { pendenciasAutonomo } from "./avisos-pendencias-autonomo.service.js";
import { pendenciasEmpresa } from "./avisos-pendencias-empresa.service.js";
import { comPadroes } from "./avisos-regras.service.js";

const ler = (cursor) => { const m = lerMarca(cursor, ([em, id]) => Number.isInteger(em) && /^[0-9a-f-]{36}$/.test(id)); return m && { em: new Date(m[0]), id: m[1] }; };
const pendencias = (conta, gestor, prefs, fazer) => (AREA[conta.tipo] === "autonomo" ? pendenciasAutonomo(conta, prefs, fazer) : gestor ? pendenciasEmpresa(gestor, prefs, fazer) : []);

export async function listar(conta, gestor, { limite, cursor }) {
  const antes = ler(cursor);
  const prefs = comPadroes(conta.preferencias);
  // As pendências vêm todas na primeira página: são poucas e são o que a pessoa precisa resolver.
  const [{ itens, proximo }, conta_, agoraPede, lidos] = await Promise.all([eventosDe(conta, gestor, { limite, antes, soFixos: !prefs.canalApp }), contarEventos(conta, gestor, !prefs.canalApp), pendencias(conta, gestor, prefs), lidosDe(conta.id)]);
  const visto = new Set(lidos);
  const comLido = (x) => ({ ...x, lido: visto.has(x.id) });
  return {
    itens: [...itens, ...(antes ? [] : agoraPede)].map(comLido), proximo: proximo && marcar([proximo.em.getTime(), proximo.id]),
    total: conta_.total + agoraPede.length, novos: conta_.novos + agoraPede.filter((x) => !visto.has(x.id)).length,
  };
}
/** O número do sino, sem a lista. `umaConexao`: para a entrega, que conta o de muita gente. */
export async function contarNovos(conta, gestor, { umaConexao = false } = {}) {
  const fazer = umaConexao ? emFila : juntas;
  const prefs = comPadroes(conta.preferencias);
  const [n, agoraPede] = await fazer([() => contarEventos(conta, gestor, !prefs.canalApp), () => pendencias(conta, gestor, prefs, fazer)]);
  const visto = new Set(agoraPede.length ? await lidosDe(conta.id) : []);
  return n.novos + agoraPede.filter((x) => !visto.has(x.id)).length;
}
/** A tela manda a lista do que mostrou. Repetir não muda nada. */
/** O sino da equipe é montado pela tela, a partir das filas: aqui só fica guardado o que cada pessoa já viu. */
export async function marcarLidosDaEquipe(conta, ids) {
  await AvisoLido.bulkCreate([...new Set(ids)].map((chave) => ({ contaId: conta.id, chave, em: agora() })), { ignoreDuplicates: true });
}
export async function marcarLidos(conta, gestor, ids) {
  await AvisoLido.bulkCreate([...new Set(ids)].map((chave) => ({ contaId: conta.id, chave, em: agora() })), { ignoreDuplicates: true });
  return { novos: await contarNovos(conta, gestor) };
}
