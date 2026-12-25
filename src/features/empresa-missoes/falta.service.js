/** Registrar falta: suspende a pessoa e devolve o valor à loja. Desfazer fica em desfazer-falta.service.js. */
import { naoPermitido } from "../../utils/app-error.js";
import { agora } from "../../utils/relogio.js";
import { devolver, exigir, mudar } from "../participacao/participacao.service.js";
import { autor, naPessoa, porPessoa } from "./agir.service.js";
import { suspenderFalta, travarFaltas } from "./suspensao-da-falta.service.js";

/** As reservas que ela ainda tem caem em seguida, na tarefa `reservas-suspensas`. Serve à loja e à equipe do Ponto União. */
export async function registrarFalta(missao, p, { por, porNome, feito, acao = "falta", antes = p.situacao }, transaction) {
  // Duas lojas registrando falta da mesma pessoa juntas: a segunda espera, e conta a primeira. A hora é a do servidor, depois da fila.
  await travarFaltas(p.contaId, transaction);
  const h = await mudar(p, { situacao: "falta", antes, faltaEm: agora() }, { por, acao, feito }, transaction);
  await devolver(missao, porPessoa(missao), "Falta", { chave: `falta:${h.id}`, por: porNome, participacaoId: p.id }, transaction);
  await suspenderFalta(missao, p, feito?.em ?? agora(), transaction);
}
export const marcarFalta = (gestor, alvo, feito) => naPessoa(gestor, alvo, async (missao, p, transaction) => {
  exigir(p, ["reservada", "confirmada"], "Só dá para registrar falta de quem reservou e não entrou.");
  if (feito.em < missao.inicioEm) throw naoPermitido("nao-comecou", "Espere a hora de começar para registrar a falta.");
  // Quem avisou o atraso tem até a hora que disse.
  if (feito.em.getTime() < missao.inicioEm.getTime() + (p.atrasoMin || 0) * 6e4) throw naoPermitido("atraso-avisado", `A pessoa avisou que chega ${p.atrasoMin} minutos depois. Espere até lá.`);
  await registrarFalta(missao, p, { ...autor(gestor), feito }, transaction);
});
