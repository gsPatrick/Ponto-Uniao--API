/** O dinheiro da empresa para a abertura do aplicativo. Cada papel recebe só o que a tela dele mostra. */
import { Fatura } from "../../models/index.js";
import { pode } from "../../middlewares/perfil.js";
import { recargas } from "../pagamentos/cobrar.service.js";
import { movimentos, saldos } from "../saldo/saldo-lista.service.js";
import { RECENTES, telasDe, visiveis } from "./faturas-lista.service.js";
import { gastoPorMes, mesAtual } from "./mes-atual.service.js";

const MOVIMENTOS = 100, FATURAS = 60, COM_ITENS = 3;
/** O gerente vê o saldo, porque publica com ele, mas não vê extrato, fatura nem gasto. As faturas antigas vêm sem as missões (`resumida`). */
export async function dinheiroBase(gestor) {
  const carteira = async () => Object.fromEntries((await saldos(gestor)).map((u) => [u.id, u.value]));
  if (!pode(gestor, "dinheiro")) return { wallet: await carteira(), moves: [], recargas: [], invoices: [], gastoMes: null, gastoPorMes: [] };
  const [wallet, moves, invoices, { gasto }, abertas] = await Promise.all([
    carteira(), movimentos(gestor, { limite: MOVIMENTOS, cursor: 0 }),
    Fatura.findAll({ where: visiveis(gestor), order: RECENTES, limit: FATURAS }).then((l) => telasDe(l, (f) => f.situacao === "aberta" || l.indexOf(f) < COM_ITENS)),
    mesAtual(gestor), recargas(gestor),
  ]);
  return { wallet, moves: moves.itens, recargas: abertas, invoices, gastoMes: gasto, gastoPorMes: await gastoPorMes(gestor, gasto.done) };
}
