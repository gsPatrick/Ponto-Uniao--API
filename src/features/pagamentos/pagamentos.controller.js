import { guardarAviso } from "./aviso-gateway.service.js";
import { receberAviso } from "./aviso.service.js";
import * as simulador from "./simular.service.js";

/** `req.bruto` são os bytes que o banco assinou. Sem ele, vale o JSON refeito, que só serve ao modo simulado. */
export async function aviso(req, res) {
  const bruto = req.bruto?.toString("utf8") ?? JSON.stringify(req.valido.body);
  res.json({ resultado: await receberAviso({ bruto, assinatura: req.get("x-assinatura") }) });
}
/** Sempre 200 quando o segredo é o certo, mesmo com aviso repetido, de teste ou de algo que não é nosso: outra resposta faria a Efí repetir. */
export async function avisoDoGateway(req, res) {
  const { credencial, segredo } = req.valido.params;
  await guardarAviso(credencial, { segredo, bruto: req.bruto?.toString("utf8") ?? JSON.stringify(req.valido.body ?? {}) });
  res.json({ ok: true });
}
export const simular = async (req, res) => res.json(await simulador.pagarCobranca(req.conta, req.valido.params.id, req.valido.body.centavos, req.ip));
