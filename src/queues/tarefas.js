/**
 * O que o servidor faz sozinho. Só a lista: cada tarefa chama um service, e todas podem rodar de novo sem repetir o efeito.
 * As de um grupo vão em ordem; os grupos andam ao mesmo tempo, para uma lenta não segurar as outras.
 */
import { distribuirTudo } from "../features/avisos/avisos-distribuir.service.js";
import { entregarNoEmail, entregarNoAparelho } from "../features/avisos/avisos-entregar.service.js";
import { entregarEmails } from "../features/emails/emails-fila.service.js";
import { pedirAosPoucos } from "../features/documentos/para-todos.service.js";
import { bloquearAtrasadas, avisarVencimentos } from "../features/faturas/bloqueio.service.js";
import { fecharFaturas } from "../features/faturas/fechar-faturas.service.js";
import { posicionarPendentes } from "../features/consultas/posicao.service.js";
import { terminarExclusoes } from "../features/conta-encerrar/excluir.service.js";
import { terminarEncerramentos } from "../features/empresa-encerrar/encerrar.service.js";
import { procurarDevolvidos } from "../features/pagamentos/devolucao.service.js";
import { separarComissao } from "../features/gateway/comissao.service.js";
import { conferirTodoDia } from "../features/gateway/conferencia.service.js";
import { cuidarDasCredenciais } from "../features/gateway/credenciais-prazo.service.js";
import { fecharRepasses } from "../features/ganhos/repasse-semanal.service.js";
import { tratarAvisos } from "../features/pagamentos/avisos-tratar.service.js";
import { conferirPendentes } from "../features/pagamentos/conferir.service.js";
import { continuarSaida } from "../features/pagamentos/saida.service.js";
import { avisarFim, confirmarSozinho, devolverSobras } from "../features/tarefas/fim-da-missao.service.js";
import { lembrarCamiseta } from "../features/camiseta/camiseta-avisos.service.js";
import { avisarVagas, lembrar, pedirPresenca } from "../features/tarefas/lembretes.service.js";
import { avisarLimites } from "../features/tarefas/limite-do-mes.service.js";
import { limpar } from "../features/tarefas/limpeza.service.js";
import { avisarSaldoBaixo } from "../features/tarefas/saldo-baixo.service.js";
import { derrubarReservas } from "../features/tarefas/reservas-suspensas.service.js";
import { tirarSemConfirmacao } from "../features/tarefas/sem-confirmacao.service.js";
import { avisarVagasPerto } from "../features/tarefas/vagas-perto.service.js";
import { avisarConvites, avisarDocumentos, encerrarSuspensoes } from "../features/tarefas/vencidos.service.js";
import { aCada, todoDia, todoMes } from "./horarios.js";

const MINUTO = 60;
export const TAREFAS = [
  { grupo: "avisos", nome: "avisos-distribuir", quando: aCada(5), fazer: distribuirTudo },
  // Sem trava: cada cópia da API pega entregas diferentes, e juntas vão mais rápido.
  { grupo: "avisos", nome: "avisos-entregar", quando: aCada(5), fazer: entregarNoAparelho, livre: true },
  // Fila própria: o servidor de e-mail é o mais lento, e a notificação não espera por ele.
  { grupo: "avisos-email", nome: "avisos-email", quando: aCada(5), fazer: entregarNoEmail, livre: true },

  // Quem grava um e-mail chama esta tarefa por queues/acordar.js. O relógio cuida do que falhou.
  { grupo: "emails", nome: "emails", quando: aCada(10), fazer: entregarEmails, livre: true },

  // Antes de "sem-confirmacao": a reserva que já ia cair não gera outra suspensão.
  { grupo: "missoes", nome: "reservas-suspensas", quando: aCada(MINUTO), fazer: derrubarReservas },
  { grupo: "missoes", nome: "sem-confirmacao", quando: aCada(MINUTO), fazer: tirarSemConfirmacao },
  { grupo: "missoes", nome: "pedir-presenca", quando: aCada(MINUTO), fazer: pedirPresenca },
  { grupo: "missoes", nome: "lembrar-camiseta", quando: aCada(MINUTO), fazer: lembrarCamiseta },
  { grupo: "missoes", nome: "lembretes", quando: aCada(MINUTO), fazer: lembrar },
  { grupo: "missoes", nome: "vagas-em-aberto", quando: aCada(MINUTO), fazer: avisarVagas },
  { grupo: "missoes", nome: "fim-da-missao", quando: aCada(MINUTO), fazer: avisarFim },
  { grupo: "missoes", nome: "sobras", quando: aCada(MINUTO), fazer: devolverSobras },
  { grupo: "missoes", nome: "horas-sozinhas", quando: aCada(5 * MINUTO), fazer: confirmarSozinho },

  { grupo: "dinheiro", nome: "conferir-pagamentos", quando: aCada(5 * MINUTO), fazer: conferirPendentes },
  // Sem trava: cada cópia da API pega avisos diferentes. Grupo próprio, para a empresa ver o saldo logo.
  { grupo: "gateway", nome: "avisos-do-gateway", quando: aCada(5), fazer: tratarAvisos, livre: true },
  { grupo: "gateway", nome: "saida-do-gateway", quando: aCada(MINUTO), fazer: continuarSaida },
  { grupo: "gateway", nome: "pix-devolvidos", quando: aCada(60 * MINUTO), fazer: procurarDevolvidos },
  { grupo: "gateway", nome: "conferencia-do-gateway", quando: todoDia(8), fazer: conferirTodoDia },
  // Depois dos Pix das pessoas. Não saiu hoje, tenta amanhã.
  { grupo: "gateway", nome: "comissao", quando: todoDia(10), fazer: separarComissao },
  { grupo: "dinheiro", nome: "repasses", quando: todoDia(6), fazer: fecharRepasses },
  { grupo: "dinheiro", nome: "faturas", quando: todoMes(4), fazer: fecharFaturas },
  { grupo: "dinheiro", nome: "bloqueio", quando: todoDia(6), fazer: bloquearAtrasadas },
  { grupo: "dinheiro", nome: "vencimentos", quando: todoDia(9), fazer: avisarVencimentos },

  { grupo: "resto", nome: "suspensoes", quando: aCada(10 * MINUTO), fazer: encerrarSuspensoes },
  // Logo depois das suspensões: quem pediu para sair sai assim que a dela termina.
  { grupo: "resto", nome: "exclusoes", quando: aCada(10 * MINUTO), fazer: terminarExclusoes },
  { grupo: "resto", nome: "encerramentos", quando: aCada(10 * MINUTO), fazer: terminarEncerramentos },
  // Quem troca de endereço também chama. Grupo próprio, para a distância aparecer logo.
  { grupo: "consultas", nome: "posicoes", quando: aCada(10 * MINUTO), fazer: posicionarPendentes },
  { grupo: "resto", nome: "vagas-perto", quando: aCada(10 * MINUTO), fazer: avisarVagasPerto },
  { grupo: "resto", nome: "limite-do-mes", quando: aCada(60 * MINUTO), fazer: avisarLimites },
  { grupo: "resto", nome: "saldo-baixo", quando: aCada(10 * MINUTO), fazer: avisarSaldoBaixo },
  { grupo: "resto", nome: "convites", quando: todoDia(9), fazer: avisarConvites },
  { grupo: "resto", nome: "documentos", quando: todoDia(9), fazer: avisarDocumentos },
  { grupo: "resto", nome: "documentos-para-todos", quando: aCada(MINUTO), fazer: pedirAosPoucos },
  { grupo: "resto", nome: "credenciais", quando: todoDia(9), fazer: cuidarDasCredenciais },
  { grupo: "resto", nome: "limpeza", quando: todoDia(3), fazer: limpar },
];
