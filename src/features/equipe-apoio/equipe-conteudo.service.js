/** O conteúdo que a equipe troca. `regras` e `funcoes` continuam nestas rotas, mas moram em `regras_versoes`: trocar aqui publica uma versão. */
import { EDITAVEL } from "../../config/conteudo/index.js";
import { REGRAS_PADRAO } from "../../config/regras.js";
import { Auditoria, Conteudo, sequelize } from "../../models/index.js";
import { naoPermitido } from "../../utils/app-error.js";
import { atualizar, conteudoAtual } from "../conteudo/conteudo-atual.service.js";
import { chavesDeHoje } from "./chaves-do-texto.js";
import { historicoDeRegras, publicarRegras, regrasAgora } from "../regras/regras.service.js";

const deRegra = (chave) => ["regras", "funcoes"].includes(chave);
async function verRegra(chave) {
  const { valores } = await regrasAgora();
  const valor = chave === "funcoes" ? valores.FUNCOES : Object.fromEntries(Object.keys(REGRAS_PADRAO).map((k) => [k, valores[k]]));
  const { itens } = await historicoDeRegras({ limite: 1, ...(chave === "funcoes" && { regra: "FUNCOES" }) });
  const trocado = itens.length > 0 && itens[0].mudancas.length > 0;
  return { chave, valor, trocado, em: trocado ? itens[0].em : null };
}
async function trocarRegra(equipe, chave, valor, motivo, ip) {
  const r = await publicarRegras(equipe, { valores: chave === "funcoes" ? { FUNCOES: valor } : valor, motivo }, ip).catch((e) => { if (e.code !== "nada-mudou") throw e; return { textosACorrigir: [] }; });
  return { ...(await verRegra(chave)), ...(chave === "regras" && { textosACorrigir: r.textosACorrigir }) };
}
const ver = (chave, linha) => ({ chave, valor: linha?.valor ?? EDITAVEL[chave], trocado: !!linha, em: linha?.atualizadoEm ?? null });
export async function listarConteudos() {
  const linhas = new Map((await Conteudo.findAll()).map((c) => [c.chave, c]));
  return { itens: await Promise.all(Object.keys(EDITAVEL).map((chave) => (deRegra(chave) ? verRegra(chave) : ver(chave, linhas.get(chave))))), chaves: await chavesDeHoje() };
}
/** A auditoria guarda o valor de antes: dá para voltar atrás. */
const mudar = (equipe, chave, acao, ip, fn) => sequelize.transaction(async (transaction) => {
  const linha = await Conteudo.findByPk(chave, { lock: true, transaction });
  const antes = linha?.valor ?? null;
  const nova = await fn(linha, transaction);
  await Auditoria.create({ contaId: equipe.id, acao, alvo: chave, detalhe: { antes }, ip }, { transaction });
  return ver(chave, nova);
});
export async function trocarConteudo(equipe, chave, valor, ip) {
  if (deRegra(chave)) return trocarRegra(equipe, chave, valor, "Trocada pela lista de conteúdos", ip);
  const novo = await trocar(equipe, chave, valor, ip);
  await atualizar();
  return novo;
}
const trocar = (equipe, chave, valor, ip) => mudar(equipe, chave, "conteudo.trocar", ip, async (linha, transaction) => {
  await Conteudo.upsert({ chave, valor, por: equipe.id }, { transaction });
  return Conteudo.findByPk(chave, { transaction });
});
/** Sem linha, vale de novo o conteúdo do código. */
export async function voltarConteudo(equipe, chave, ip) {
  // Quem aceitou a versão nova voltaria a dever o aceite da antiga; e função criada depois sumiria das missões dela.
  if (chave === "legal") throw naoPermitido("versao-legal", "Termos publicados não voltam atrás. Publique uma versão nova com o texto certo.");
  if (chave === "funcoes") throw naoPermitido("funcoes", "Para desfazer, envie a lista de funções de novo. O valor anterior está no registro.");
  if (chave === "regras") return trocarRegra(equipe, chave, REGRAS_PADRAO, "Voltou aos valores iniciais", ip);
  const antes = await conteudoAtual();
  const preso = chave === "cursos" && antes.funcoes.find((f) => f.curso && !EDITAVEL.cursos.some((c) => c.id === f.id));
  if (preso) throw naoPermitido("curso-em-uso", `A função ${preso.nome} depende de um curso criado depois. Troque os cursos em vez de voltar ao padrão.`);
  const novo = await voltar(equipe, chave, ip);
  await atualizar();
  return novo;
}
const voltar = (equipe, chave, ip) => mudar(equipe, chave, "conteudo.voltar", ip, async (linha, transaction) => { await linha?.destroy({ transaction }); });
