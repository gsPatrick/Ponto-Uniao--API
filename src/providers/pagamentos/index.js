/**
 * Banco: cobra empresas (Pix e boleto) e paga autônomos (Pix). Quem chama não pergunta o modo: pede o provedor daquele registro.
 *
 * Todo provedor tem:
 * nome, esperaEquipe → quem conclui é uma pessoa: as tarefas automáticas não perguntam, não reenviam e não dão nada como falha
 * criarCobranca   → { codigo, qr }
 * consultarCobranca → { situacao: aberta | paga | vencida | cancelada, centavos, em }
 * enviarPix, consultarPix → { situacao: enviando | pago | falhou | desconhecido, motivo, em }
 *   `desconhecido`: o banco nunca recebeu este id, então dá para enviar.
 * lerAviso        → { tipo: cobranca | pix, id, situacao, centavos, motivo, em }, só com assinatura certa
 * O `id` é sempre nosso e vai em toda chamada: repetir com o mesmo id não cobra nem paga de novo.
 *
 * O do ambiente: `manual` em produção, `simulado` fora dela. A Efí só cuida do registro que nasceu automático, e o automático nasce desligado.
 * O plano está em Maturacao/17-modo-financeiro.md.
 */
import { env } from "../../config/env.js";
import { efiDe } from "./efi/aberta.js";
import { manual } from "./manual.js";
import { provedorSimulado } from "./simulado.js";

export { assinar, simulado, zerarSimulado } from "./simulado.js";
const PROVEDORES = { manual, simulado: provedorSimulado };
/** Falam com a conta gravada no registro. Fora de um registro não existem: nunca são o do ambiente. */
const COM_CREDENCIAL = { efi: efiDe };

export function modoDe({ producao, PAGAMENTOS_MODO = "simulado" }) {
  if (producao && PAGAMENTOS_MODO === "simulado") throw new Error("PAGAMENTOS_MODO: produção exige manual ou um fornecedor de pagamento");
  return PAGAMENTOS_MODO;
}
/** O provedor com que o registro nasceu cuida dele até o fim. Sem nome gravado, ou para algo novo, vale o do ambiente. */
export function provedorDe(registro) {
  if (registro?.credencialId && Object.hasOwn(COM_CREDENCIAL, registro.provedor)) return COM_CREDENCIAL[registro.provedor](registro);
  const nome = modoDe({ producao: env.producao, PAGAMENTOS_MODO: registro?.provedor ?? env.PAGAMENTOS_MODO });
  // Nunca cai em outro: pagar pelo provedor errado pode pagar duas vezes.
  if (!Object.hasOwn(PROVEDORES, nome)) throw new Error(`provedor de pagamento desconhecido: ${nome}`);
  return PROVEDORES[nome];
}

/** Os que têm um banco para perguntar. O vazio conta quando o do ambiente tem. Vai para o SQL das tarefas automáticas. */
export const COM_BANCO = () => [...Object.values(PROVEDORES).filter((p) => !p.esperaEquipe).map((p) => p.nome), ...Object.keys(COM_CREDENCIAL)];
/** Atalhos sem registro: falam com o provedor do ambiente. Com um registro na mão, use provedorDe(registro). */
export const esperaEquipe = () => provedorDe().esperaEquipe;
export const criarCobranca = async (dados) => provedorDe().criarCobranca(dados);
export const consultarCobranca = async (id) => provedorDe().consultarCobranca(id);
export const enviarPix = async (dados) => provedorDe().enviarPix(dados);
export const consultarPix = async (id) => provedorDe().consultarPix(id);
export const lerAviso = (aviso) => provedorDe().lerAviso(aviso);
