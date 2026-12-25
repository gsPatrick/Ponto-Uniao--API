import { EDITAVEL } from "../../config/conteudo/index.js";
import { Auditoria, Conteudo, sequelize } from "../../models/index.js";
import { invalido, naoPermitido } from "../../utils/app-error.js";
import { atualizar, conteudoAtual } from "../conteudo/conteudo-atual.service.js";
import { CITADAS } from "./equipe-regras.constants.js";

const ver = (chave, linha) => ({ chave, valor: linha?.valor ?? EDITAVEL[chave], trocado: !!linha, em: linha?.atualizadoEm ?? null });
export async function listarConteudos() {
  const linhas = new Map((await Conteudo.findAll()).map((c) => [c.chave, c]));
  return { itens: Object.keys(EDITAVEL).map((chave) => ver(chave, linhas.get(chave))) };
}
/** A auditoria guarda o valor de antes: dá para voltar atrás. */
const mudar = (equipe, chave, acao, ip, fn) => sequelize.transaction(async (transaction) => {
  const linha = await Conteudo.findByPk(chave, { lock: true, transaction });
  const antes = linha?.valor ?? null;
  const nova = await fn(linha, transaction);
  await Auditoria.create({ contaId: equipe.id, acao, alvo: chave, detalhe: { antes }, ip }, { transaction });
  return ver(chave, nova);
});
/** Os textos que ainda contam a regra antiga. */
const textosACorrigir = (antes, depois) => Object.entries(CITADAS).filter(([regra]) => JSON.stringify(antes[regra]) !== JSON.stringify(depois[regra])).map(([regra, onde]) => ({ regra, onde }));
export async function trocarConteudo(equipe, chave, valor, ip) {
  const antes = await conteudoAtual();
  const semCurso = chave === "funcoes" && valor.find((f) => f.curso && !antes.cursos.some((c) => c.id === f.id));
  if (semCurso) throw invalido("sem-curso", `Crie antes o curso "${semCurso.id}". Sem ele, ninguém consegue reservar ${semCurso.nome}.`, { campo: "valor" });
  const novo = await trocar(equipe, chave, valor, ip);
  await atualizar();
  return { ...novo, ...(chave === "regras" && { textosACorrigir: textosACorrigir(antes.regras, valor) }) };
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
  const antes = await conteudoAtual();
  const preso = chave === "cursos" && antes.funcoes.find((f) => f.curso && !EDITAVEL.cursos.some((c) => c.id === f.id));
  if (preso) throw naoPermitido("curso-em-uso", `A função ${preso.nome} depende de um curso criado depois. Troque os cursos em vez de voltar ao padrão.`);
  const novo = await voltar(equipe, chave, ip);
  await atualizar();
  return { ...novo, ...(chave === "regras" && { textosACorrigir: textosACorrigir(antes.regras, novo.valor) }) };
}
const voltar = (equipe, chave, ip) => mudar(equipe, chave, "conteudo.voltar", ip, async (linha, transaction) => { await linha?.destroy({ transaction }); });
