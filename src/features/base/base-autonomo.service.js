/** Tudo o que a área do autônomo precisa para abrir, em uma resposta (mapa, seção 3). Só junta: cada parte é calculada na própria feature. */
import { agora } from "../../utils/relogio.js";
import { diaEm } from "../../utils/tempo.js";
import { listasDe } from "../autonomo-listas/autonomo-listas.service.js";
import { perfilBase } from "../autonomo-perfil/perfil-base.service.js";
import { avisosDe } from "../avisos/avisos-eventos.service.js";
import { verPreferencias } from "../conta/preferencias.service.js";
import { acessosDe } from "../conta/seguranca.service.js";
import { verChave } from "../ganhos/chave-pix.service.js";
import { ganhosBase } from "../ganhos/ganhos-base.service.js";
import { contestacoes } from "../ganhos/ganhos-contestar.service.js";
import { verGastos } from "../ganhos/gastos.service.js";
import { missoesDaBase } from "../missoes/lista-autonomo.service.js";
import { fichaDe } from "../missoes/requisitos.service.js";
import { cancelamentosDe } from "../reputacao/reputacao.service.js";
import { numerosAutonomo } from "../reputacao/numeros.service.js";
import { apoioBase } from "../suporte/apoio-base.service.js";
import { contaEmVerificacao } from "../alertas/alertas.service.js";
import { suspensaoAtiva, verPausa } from "../suspensao/suspensao.service.js";
import { GASTOS_NA_BASE } from "./base.constants.js";

export async function baseAutonomo({ conta, autonomo, sessao }) {
  const { id } = conta, daFicha = fichaDe(id);
  const [missions, ganhos, avisos, pausa, ficha, numeros, cancels, perfil, listas, gastos, contestados, apoio, acessos, verificacao] = await Promise.all([
    conta.situacao === "ativa" ? missoesDaBase({ conta, autonomo }) : [],
    ganhosBase(id), avisosDe(conta), suspensaoAtiva(id), daFicha, numerosAutonomo(id, undefined, daFicha), cancelamentosDe(id), perfilBase(autonomo, conta), listasDe(id),
    verGastos(conta, { periodo: "tudo", limite: GASTOS_NA_BASE, cursor: 0 }), contestacoes(id), apoioBase(conta), acessosDe(conta, sessao), contaEmVerificacao(id),
  ]);
  const { tipo: pixTipo, pix } = verChave(autonomo);
  return {
    day: diaEm(agora()), worker: { name: autonomo.nome, rating: ficha.nota, done: ficha.feitas, trainings: ficha.cursos },
    missions, ...ganhos, cancels, events: avisos.events, pause: verPausa(pausa) ?? null, numeros,
    // As preferências vêm primeiro: um dado da pessoa nunca é trocado por uma opção de mesmo nome.
    settings: { ...verPreferencias(conta, sessao), ...perfil, ...listas, ...apoio, ...acessos, verificacao, pix, pixTipo, gastos: gastos.itens, contestados: contestados.itens, lidos: avisos.lidos },
  };
}
