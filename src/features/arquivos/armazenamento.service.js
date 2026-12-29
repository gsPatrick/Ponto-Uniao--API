/** Onde os arquivos ficam, quanto ocupam e se a conexão responde. Nunca devolve chave, conta nem nome do espaço. */
import { randomBytes, randomUUID } from "node:crypto";
import { QueryTypes } from "sequelize";
import { env } from "../../config/env.js";
import { Auditoria, sequelize } from "../../models/index.js";
import { apagar, guardar, ler } from "../../providers/armazenamento/index.js";
import { agora } from "../../utils/relogio.js";
import { FUSO } from "../../utils/tempo.js";
import { DA_EMPRESA } from "./arquivos.constants.js";

/** Arquivo que ocupa espaço: também o documento antigo, já trocado, que fica no histórico. */
const OCUPA = "situacao IN ('pronto', 'trocado')";
/** De que tipo é cada arquivo, pelo papel dele. A ordem conta: contrato e procuração vêm antes dos outros documentos. */
const TIPO = `CASE
  WHEN papel IN (:empresa) THEN 'contratos'
  WHEN papel LIKE 'doc:%' OR papel IN ('frente', 'verso', 'selfie', 'carteira') THEN 'documentos'
  WHEN papel LIKE 'anexo:%' THEN 'anexos' WHEN papel LIKE 'recarga:%' THEN 'comprovantes'
  WHEN papel LIKE 'comunidade:%' THEN 'comunidade' WHEN papel LIKE 'seguro:%' THEN 'seguro' WHEN papel LIKE 'curso:%' THEN 'cursos'
  ELSE 'fotos' END`;
const MESES = 6;
const consultar = (sql) => sequelize.query(sql, { replacements: { empresa: DA_EMPRESA, agora: agora() }, type: QueryTypes.SELECT });
const numeros = (l) => ({ ...l, bytes: Number(l.bytes) });

export async function verArmazenamento() {
  const [[total], tipos, meses, [fila]] = await Promise.all([
    consultar(`SELECT count(*)::int AS quantos, coalesce(sum(tamanho), 0)::bigint AS bytes, coalesce(max(tamanho), 0)::int AS maior, count(*) FILTER (WHERE guardar_ate IS NOT NULL)::int AS guardados, count(*) FILTER (WHERE situacao = 'trocado')::int AS trocados FROM arquivos WHERE ${OCUPA}`),
    consultar(`SELECT ${TIPO} AS id, count(*)::int AS quantos, sum(tamanho)::bigint AS bytes FROM arquivos WHERE ${OCUPA} GROUP BY 1 ORDER BY 3 DESC, 1`),
    consultar(`SELECT to_char(m.mes, 'YYYY-MM') AS mes, count(a.id)::int AS quantos, coalesce(sum(a.tamanho), 0)::bigint AS bytes
      FROM generate_series(date_trunc('month', CAST(:agora AS timestamptz) AT TIME ZONE '${FUSO}') - interval '${MESES - 1} months', date_trunc('month', CAST(:agora AS timestamptz) AT TIME ZONE '${FUSO}'), interval '1 month') AS m(mes)
      LEFT JOIN arquivos a ON a.${OCUPA} AND a.criado_em >= m.mes AT TIME ZONE '${FUSO}' AND a.criado_em < (m.mes + interval '1 month') AT TIME ZONE '${FUSO}' GROUP BY 1 ORDER BY 1`),
    consultar("SELECT count(*)::int AS quantos FROM arquivos_apagar"),
  ]);
  return { onde: env.ARQUIVOS_MODO === "r2" ? "cloudflare" : "servidor", ...numeros(total), apagando: fila.quantos, tipos: tipos.map(numeros), meses: meses.map(numeros) };
}
/** Grava, lê, compara e apaga um arquivo de teste, pelo mesmo caminho dos de verdade. */
export async function testarArmazenamento(equipe, ip) {
  const id = randomUUID(), conteudo = randomBytes(4096); let ok = false;
  try { await guardar(id, conteudo); ok = (await ler(id)).equals(conteudo); } catch { /* o motivo já foi para o log */ }
  try { await apagar(id); } catch { ok = false; }
  await Auditoria.create({ contaId: equipe.id, acao: "armazenamento.testar", alvo: "arquivos", detalhe: { ok }, ip, em: agora() });
  return { ok, texto: ok ? "Guardou, abriu e apagou um arquivo de teste." : "Não deu para guardar e abrir um arquivo agora. Tente de novo em alguns minutos. Se continuar, avise quem cuida do sistema." };
}
