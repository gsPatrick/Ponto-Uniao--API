import { sequelize } from "../config/database.js";
import { conflito, invalido } from "../utils/app-error.js";
import { catchAsync } from "../utils/catch-async.js";
import { resumo } from "../utils/cripto.js";

/**
 * Mesma Idempotency-Key, mesma resposta: o celular pode repetir sem fazer duas vezes.
 * Se a API cair no meio, a chave fica livre depois de um minuto. Usar depois de `autenticar`.
 */
export const idempotencia = catchAsync(async (req, res, next) => {
  const chave = req.get("idempotency-key");
  if (!chave) return next();
  if (chave.length > 100) throw invalido("chave", "Chave de repetição inválida.");
  const id = { conta: req.conta.id, chave };
  const pedido = resumo(`${req.method} ${req.originalUrl} ${JSON.stringify(req.body ?? null)}`);
  const [novas] = await sequelize.query("INSERT INTO idempotencias (conta_id, chave, pedido_hash) VALUES (:conta, :chave, :pedido) ON CONFLICT (conta_id, chave) DO UPDATE SET em = now() WHERE idempotencias.status IS NULL AND idempotencias.pedido_hash = EXCLUDED.pedido_hash AND idempotencias.em < now() - interval '1 minute' RETURNING chave", { replacements: { ...id, pedido } });
  if (!novas.length) {
    const [[antes]] = await sequelize.query("SELECT pedido_hash, status, corpo FROM idempotencias WHERE conta_id = :conta AND chave = :chave", { replacements: id });
    if (antes && antes.pedido_hash !== pedido) throw conflito("chave-repetida", "Esta chave já foi usada em outra ação.");
    if (!antes?.status) throw conflito("em-andamento", "Esta ação ainda está sendo feita.");
    return antes.corpo === null ? res.status(antes.status).end() : res.status(antes.status).json(antes.corpo);
  }
  // Grava antes de responder. Erro 5xx, limite ou queda soltam a chave, para tentar de novo.
  const fim = res.end.bind(res);
  let corpo = null;
  const json = res.json.bind(res);
  res.json = (v) => { corpo = v; return json(v); };
  res.end = (...args) => {
    const guarda = res.statusCode < 500 && res.statusCode !== 429;
    sequelize.query(guarda ? "UPDATE idempotencias SET status = :status, corpo = :corpo WHERE conta_id = :conta AND chave = :chave" : "DELETE FROM idempotencias WHERE conta_id = :conta AND chave = :chave",
      { replacements: { ...id, status: res.statusCode, corpo: corpo === null ? null : JSON.stringify(corpo) } }).catch(() => {}).finally(() => fim(...args));
    return res;
  };
  next();
});
