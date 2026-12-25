/** Porta de entrada do banco. A assinatura vale mais que qualquer campo: sem ela, nada é lido. */
import { z } from "zod";
import { provedorDe } from "../../providers/pagamentos/index.js";
import { invalido } from "../../utils/app-error.js";
import { aplicarCobranca } from "./cobranca-aplicar.service.js";
import { aplicarPix } from "./pix.service.js";

const comum = { id: z.string().min(1).max(100), centavos: z.number().int().positive().nullish(), motivo: z.string().max(300).default(""), em: z.coerce.date().nullish() };
const aviso = z.discriminatedUnion("tipo", [
  z.object({ tipo: z.literal("cobranca"), situacao: z.enum(["aberta", "paga", "vencida", "cancelada"]), ...comum }),
  z.object({ tipo: z.literal("pix"), situacao: z.enum(["enviando", "pago", "falhou"]), ...comum }),
]);
export async function receberAviso({ bruto, assinatura }) {
  const provedor = provedorDe(); // quem leu o aviso é quem confirma
  const lido = aviso.safeParse(provedor.lerAviso({ bruto, assinatura }));
  if (!lido.success) throw invalido("aviso-invalido", "Aviso em formato desconhecido.");
  const { tipo, ...a } = lido.data;
  if (tipo === "cobranca") return aplicarCobranca(a);
  if (a.situacao !== "falhou") return aplicarPix(a);
  // Falha devolve o valor para a pessoa, que pode receber de novo: antes, confirma com o banco.
  const agora = await provedor.consultarPix(a.id);
  return aplicarPix(["falhou", "desconhecido"].includes(agora.situacao) ? a : { ...agora, id: a.id });
}
