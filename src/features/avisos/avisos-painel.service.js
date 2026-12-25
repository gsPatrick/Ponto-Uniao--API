/** O painel vê como o aviso fica no sino, no celular e no e-mail, antes de salvar. Os dados são inventados: nada de uma pessoa de verdade. */
import { AVISOS, CANAIS_AVISO, desligaveis, EXEMPLO_DE, PORQUE_FIXO } from "../../config/conteudo/avisos.js";
import { conferirConteudo } from "../conteudo/conteudos-conferir.service.js";
import { conteudoAgora } from "../conteudo/conteudos-ler.service.js";
import { APLICATIVO } from "./avisos.constants.js";
import { montarDoAviso } from "./avisos-email.service.js";
import { mensagemPush } from "./avisos-mensagem.service.js";
import { ligado, montarCom } from "./avisos-textos.service.js";

const comPorque = (a) => ({ obrigatorio: a.fixo ? PORQUE_FIXO[a.fixo] : "", umFica: !!a.umFica });
/** Cada aviso, com o que dá para usar no texto e por onde ele sai agora. */
export async function listar() {
  const { versao, valor } = await conteudoAgora("avisos");
  return { versao, itens: Object.entries(AVISOS).map(([modelo, a]) => ({
    modelo, nome: a.nome, area: a.area, ...comPorque(a), chaves: a.chaves.map((nome) => ({ nome, exemplo: String(EXEMPLO_DE[nome]) })), pede: a.pede,
    canais: a.canais.map((id) => ({ id, nome: CANAIS_AVISO[id], ligado: ligado(modelo, valor, id), desliga: desligaveis(a).includes(id) })),
  })) };
}
/** `textos`: os que a pessoa está escrevendo, com as mesmas conferências de salvar. Sem eles, os de agora. Não grava nem manda nada. */
export async function previa(modelo, { textos }) {
  const { valor: atual } = await conteudoAgora("avisos"), a = AVISOS[modelo];
  const valor = textos ? await conferirConteudo("avisos", { ...atual, [modelo]: textos }) : atual;
  const { titulo = "", texto = "", botao = "" } = montarCom(modelo, EXEMPLO_DE, valor), tem = (canal) => a.canais.includes(canal) && ligado(modelo, valor, canal);
  const area = a.area === "empresa" ? "empresa" : "autonomo", { notification } = mensagemPush({ area, tipo: a.tipo, titulo: titulo || APLICATIVO[area], texto, botao, id: "previa" });
  return { modelo, nome: a.nome, area: a.area, ...comPorque(a), titulo, texto, botao,
    sino: tem("sino") ? { titulo, texto } : null, celular: tem("celular") || modelo === "varios" ? { titulo: notification.title, texto: notification.body, botao } : null,
    email: tem("email") ? await montarDoAviso(area, { tipo: a.tipo, titulo, texto, botao }) : null };
}
