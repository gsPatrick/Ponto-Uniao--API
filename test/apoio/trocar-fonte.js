/**
 * Prova de que a regressão pega o erro: troca um trecho do código só na memória deste processo.
 * O arquivo do projeto nunca é tocado. Quem usa é scripts/provar.js, com `node --import`.
 */
import { registerHooks } from "node:module";

const { arquivo, de, para } = JSON.parse(process.env.PROVA);
registerHooks({
  load(url, contexto, proximo) {
    const r = proximo(url, contexto);
    if (!url.split("?")[0].endsWith(`/${arquivo}`)) return r;
    const fonte = String(r.source);
    if (fonte.split(de).length !== 2) throw new Error(`PROVA VELHA: o trecho não aparece uma vez só em ${arquivo}`);
    return { ...r, source: fonte.replace(de, () => para) };
  },
});
