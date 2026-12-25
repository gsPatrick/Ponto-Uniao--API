import { ativas, FUNCOES } from "../../config/funcoes.js";
import { textoDoSelo } from "../../config/conteudo/conquistas.js";
import { PRIMEIRA_PONTUACAO, regra } from "../../config/regras.js";
import { pesosDeAgora } from "./pesos.service.js";
import { CONQUISTAS } from "../missoes/missoes.constants.js";

const numero = (n) => n.toLocaleString("pt-BR");
const missoes = (n) => `${n} ${n === 1 ? "missão" : "missões"}`;
const taxaDe = ({ feitas, faltas }) => feitas / Math.max(1, feitas + faltas);

/** { value, isNew, parts }. Sem avaliação e sem falta vale a inicial: a primeira missão não derruba ninguém. */
export function pontuacao(ficha) {
  const { nota, feitas, faltas, presenca, pesos = pesosDeAgora() } = ficha;
  const taxa = taxaDe(ficha);
  const parts = [
    { id: "nota", name: "Nota das lojas", text: nota ? `${numero(nota)} de 5` : "Sem avaliação ainda", got: Math.round((nota / 5) * pesos.nota), max: pesos.nota },
    { id: "presenca", name: "Presença", text: presenca === null ? "Sem missões ainda" : `${presenca}% das missões`, got: Math.round(taxa * pesos.presenca), max: pesos.presenca },
    { id: "feitas", name: "Experiência", text: `${feitas} de ${missoes(pesos.cheia)}`, got: Math.round(Math.min(1, feitas / pesos.cheia) * pesos.feitas), max: pesos.feitas },
  ];
  const isNew = !nota && !faltas;
  return { value: isNew ? PRIMEIRA_PONTUACAO : parts.reduce((t, p) => t + p.got, 0), isNew, parts };
}
/** Funções que a pessoa já pode reservar, contando curso e conquista. */
export const funcoesLivres = (ficha) => ativas().filter((f) => (!f.curso || ficha.cursos.includes(f.id)) && (!f.conquista || ficha.conquistas[f.conquista])).map((f) => f.id);

/** Só para dizer o que falta. Quem decide se a pessoa tem a conquista é `selosDe`. */
const PEDE = { confianca: () => ({ nota: regra.SELO_CONFIANCA_NOTA, feitas: regra.SELO_CONFIANCA_MISSOES }), pontual: () => ({ pct: regra.SELO_PONTUAL_PCT, feitas: regra.SELO_PONTUAL_MISSOES }) };
/** O que falta para cada conquista que abre missões especiais, com os textos da tela. */
function passos(id, ficha) {
  const { nota, feitas, faltas } = ficha;
  const pede = PEDE[id]();
  const lista = [];
  if (pede.nota) {
    const ok = nota >= pede.nota;
    lista.push({ ok, text: !nota ? "Você ainda não tem nota" : `Sua nota é ${numero(nota)}${ok ? "" : " e precisa subir"}` });
  }
  // Pede 100% e a pessoa já faltou: nenhuma missão nova apaga a falta.
  if (pede.pct === 100 && faltas) return [{ ok: false, text: `${faltas === 1 ? "Há 1 falta" : `Há ${faltas} faltas`} na conta, e esta conquista pede presença em todas` }];
  // Com n feitas e f faltas, n / (n + f) >= pct / 100 quando n >= f * pct / (100 - pct).
  const pelaPresenca = pede.pct && faltas ? Math.ceil((faltas * pede.pct) / (100 - pede.pct)) : 0;
  const faltam = Math.max(0, pede.feitas - feitas, pelaPresenca - feitas);
  lista.push({ ok: !faltam, text: faltam ? `${faltam === 1 ? "Falta" : "Faltam"} ${missoes(faltam)}${faltas ? " sem nova falta" : ""}` : `${missoes(feitas)} na conta` });
  return lista;
}
/** vagas: [{ funcao, seal, n }] das missões abertas para esta pessoa. */
export const conquistasEspeciais = (ficha, vagas) => Object.entries(CONQUISTAS).map(([id, c]) => {
  const daFuncao = FUNCOES.filter((f) => f.conquista === id);
  const soma = (escolhe) => vagas.filter(escolhe).reduce((t, v) => t + v.n, 0);
  return {
    id, name: c.nome, text: textoDoSelo(id), ok: ficha.conquistas[id], steps: passos(id, ficha),
    roles: daFuncao.map((f) => ({ id: f.id, name: f.nome, jobs: soma((v) => v.funcao === f.id) })),
    asked: soma((v) => v.seal === id && !daFuncao.some((f) => f.id === v.funcao)),
  };
});
