/** O livro do saldo de uma empresa, com o que ainda dá para corrigir em cada entrada. */
import { Empresa } from "../../models/index.js";
import { naoExiste } from "../../utils/app-error.js";
import { reais } from "../../utils/horas.js";
import { consulta } from "../ganhos/ganhos-lista.service.js";
import { movimentos, saldos } from "../saldo/saldo-lista.service.js";

/** `corrigivel`: só nas entradas. É o que `corrigir` aceita, já sem o que foi tirado antes. */
export async function movimentosDaEmpresa(id, q) {
  if (!(await Empresa.count({ where: { id } }))) throw naoExiste("Não encontramos esta empresa.");
  const dona = { empresaId: id }, [lista, unidades] = await Promise.all([movimentos(dona, q), saldos(dona)]);
  const entradas = lista.itens.filter((v) => v.kind === "recarga").map((v) => v.id);
  const resta = new Map(entradas.length ? (await consulta(`SELECT m.id, (m.centavos + coalesce((SELECT sum(x.centavos) FROM movimentos x WHERE x.chave LIKE 'ajuste:' || m.id || ':%'), 0))::bigint AS centavos FROM movimentos m WHERE m.id IN (:entradas)`, { entradas })).map((l) => [l.id, reais(l.centavos)]) : []);
  return { ...lista, itens: lista.itens.map((v) => (resta.has(v.id) ? { ...v, corrigivel: resta.get(v.id) } : v)), unidades };
}
