/**
 * Copia os arquivos da pasta local para o R2, já cifrados. Uso: npm run arquivos:mudar
 * Pode parar e rodar de novo: o que já está lá, igual, é pulado. Confere cada cópia e nunca apaga o original.
 * Ordem: rode com a API ainda em `local`, troque ARQUIVOS_MODO para r2, reinicie a API e rode mais uma vez para levar o que chegou no meio.
 */
import { createHash } from "node:crypto";
import { QueryTypes } from "sequelize";
import { sequelize } from "../src/config/database.js";
import { env } from "../src/config/env.js";
import { criarLocal } from "../src/providers/armazenamento/local.js";
import { criarR2 } from "../src/providers/armazenamento/r2.js";

const LOTE = 200, JUNTOS = 4, md5 = (b) => createHash("md5").update(b).digest("hex");
const faltam = ["R2_ACCOUNT_ID", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_BUCKET_NAME"].filter((n) => !env[n]);
const conta = { copiados: 0, "já estavam lá": 0, "só no R2": 0, "sem original": 0, falharam: 0 };
async function levar(id, local, r2) {
  const la = await r2.ver(id);
  const bytes = await local.ler(id).catch((e) => { if (e.code === "sem-arquivo") return null; throw e; });
  if (!bytes) return la ? "só no R2" : "sem original";
  if (la?.tamanho === bytes.length && la.md5 === md5(bytes)) return "já estavam lá";
  // O mesmo id nunca muda de conteúdo depois de pronto. Diferente é cópia que parou no meio.
  await r2.guardar(id, bytes);
  if (!(await r2.ler(id)).equals(bytes)) throw Object.assign(new Error(), { code: "copia-diferente" });
  return "copiados";
}
if (faltam.length) { console.error(`Falta preencher no .env: ${faltam.join(", ")}`); process.exitCode = 1; } else {
  const local = criarLocal(env.ARQUIVOS_PASTA), r2 = criarR2(env);
  let depois = "00000000-0000-0000-0000-000000000000", parar = false, seguidas = 0;
  process.on("SIGINT", () => { parar = true; console.log("Parando depois dos que estão no meio. Rode de novo para continuar."); });
  try {
    while (!parar) {
      // Só o que ainda tem dono: arquivo de quem excluiu a conta não volta a existir.
      const fila = await sequelize.query("SELECT id FROM arquivos WHERE situacao IN ('pronto','trocado') AND id > :depois ORDER BY id LIMIT :lote", { replacements: { depois, lote: LOTE }, type: QueryTypes.SELECT });
      if (!fila.length) break;
      depois = fila.at(-1).id;
      await Promise.all(Array.from({ length: JUNTOS }, async () => {
        for (let l; !parar && (l = fila.shift());) try { conta[await levar(l.id, local, r2)] += 1; seguidas = 0; } catch (e) {
          conta.falharam += 1; console.error(`${l.id}: ${e.code ?? e.name}`);
          if (++seguidas >= 10) { parar = true; console.error("Dez falhas seguidas. Confira com npm run arquivos:teste."); }
        }
      }));
      console.log(Object.entries(conta).filter(([, n]) => n).map(([o, n]) => `${o}: ${n}`).join(" · "));
    }
    if (conta["sem original"]) console.error(`${conta["sem original"]} estão no banco e em nenhum dos dois lugares.`);
    if (!conta.falharam && !conta["sem original"] && !parar) console.log("Tudo conferido no R2. A pasta local continua como estava.");
    if (conta.falharam || conta["sem original"] || parar) process.exitCode = 1;
  } catch (e) { console.error(`Parou: ${e.code ?? e.name}`); process.exitCode = 1; } finally { r2.fechar(); await sequelize.close(); }
}
