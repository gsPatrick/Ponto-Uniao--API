/** Onde os arquivos ficam, quanto ocupam e se a conexão responde. Nunca devolve chave, conta nem nome do espaço. */
import { randomBytes, randomUUID } from "node:crypto";
import { QueryTypes } from "sequelize";
import { env } from "../../config/env.js";
import { Auditoria, sequelize } from "../../models/index.js";
import { apagar, guardar, ler } from "../../providers/armazenamento/index.js";
import { agora } from "../../utils/relogio.js";

export async function verArmazenamento() {
  const [l] = await sequelize.query("SELECT count(*)::int AS quantos, coalesce(sum(tamanho), 0)::bigint AS bytes, count(*) FILTER (WHERE guardar_ate IS NOT NULL)::int AS guardados FROM arquivos WHERE situacao = 'pronto'", { type: QueryTypes.SELECT });
  return { onde: env.ARQUIVOS_MODO === "r2" ? "cloudflare" : "servidor", quantos: l.quantos, bytes: Number(l.bytes), guardados: l.guardados };
}
/** Grava, lê, compara e apaga um arquivo de teste, pelo mesmo caminho dos de verdade. */
export async function testarArmazenamento(equipe, ip) {
  const id = randomUUID(), conteudo = randomBytes(4096); let ok = false;
  try { await guardar(id, conteudo); ok = (await ler(id)).equals(conteudo); } catch { /* o motivo já foi para o log */ }
  try { await apagar(id); } catch { ok = false; }
  await Auditoria.create({ contaId: equipe.id, acao: "armazenamento.testar", alvo: "arquivos", detalhe: { ok }, ip, em: agora() });
  return { ok, texto: ok ? "Guardou, abriu e apagou um arquivo de teste." : "Não deu para guardar e abrir um arquivo agora. Tente de novo em alguns minutos. Se continuar, avise quem cuida do sistema." };
}
