/** Peças dos testes de turma, carteira e verificação. */
import { criarTurma } from "../../src/features/turmas/turmas-equipe.service.js";
import { agora } from "../../src/utils/relogio.js";
import { diaEm, somarDias } from "../../src/utils/tempo.js";

export const TURMA = (extra = {}) => ({ name: "Caixa na prática", text: "Uma manhã no caixa.", curso: "caixa", place: "Rua Exemplo, 10", how: "Leve um documento.", date: somarDias(diaEm(agora()), 3), start: 9, hours: 3, ...extra });
export const novaTurma = (equipe, extra) => criarTurma(equipe.conta, TURMA(extra), "1.1.1.1");
export const LUGAR = (id) => `/v1/cursos/turmas/${id}/inscricao`;
const PDF = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF");
/** Envia uma carteira de trabalho e devolve a resposta. */
export async function mandarCarteira(a, funcoes) {
  const e = (await a.n.post("/v1/cursos/carteira")).corpo; await a.n.put(e.enviarPara, PDF);
  return a.n.post("/v1/cursos/carteira/confirmar", { arquivo: e.id, funcoes });
}
