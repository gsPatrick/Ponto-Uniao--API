import { ativas, FUNCOES } from "../../config/funcoes.js";
import { PRIMEIRA_PONTUACAO } from "../../config/regras.js";
import { CONQUISTAS } from "../missoes/missoes.constants.js";
import { PASSOS, PESO, VETERANO } from "./reputacao.constants.js";

const numero = (n) => n.toLocaleString("pt-BR");
const missoes = (n) => `${n} ${n === 1 ? "missão" : "missões"}`;
const taxaDe = ({ feitas, faltas }) => feitas / Math.max(1, feitas + faltas);

/** { value, isNew, parts }. Sem avaliação e sem falta vale a inicial: a primeira missão não derruba ninguém. */
export function pontuacao(ficha) {
  const { nota, feitas, faltas, presenca } = ficha;
  const taxa = taxaDe(ficha);
  const parts = [
    { id: "nota", name: "Nota das lojas", text: nota ? `${numero(nota)} de 5` : "Sem avaliação ainda", got: Math.round((nota / 5) * PESO.nota), max: PESO.nota },
    { id: "presenca", name: "Presença", text: presenca === null ? "Sem missões ainda" : `${presenca}% das missões`, got: Math.round(taxa * PESO.presenca), max: PESO.presenca },
    { id: "feitas", name: "Experiência", text: `${feitas} de ${VETERANO} missões`, got: Math.round(Math.min(1, feitas / VETERANO) * PESO.feitas), max: PESO.feitas },
  ];
  const isNew = !nota && !faltas;
  return { value: isNew ? PRIMEIRA_PONTUACAO : parts.reduce((t, p) => t + p.got, 0), isNew, parts };
}
/** Funções que a pessoa já pode reservar, contando curso e conquista. */
export const funcoesLivres = (ficha) => ativas().filter((f) => (!f.curso || ficha.cursos.includes(f.id)) && (!f.conquista || ficha.conquistas[f.conquista])).map((f) => f.id);

/** O que falta para cada conquista que abre missões especiais, com os textos da tela. */
function passos(id, ficha) {
  const { nota, feitas, faltas } = ficha;
  const pede = PASSOS[id];
  const lista = [];
  if (pede.nota) {
    const ok = nota >= pede.nota;
    lista.push({ ok, text: !nota ? "Você ainda não tem nota" : `Sua nota é ${numero(nota)}${ok ? "" : " e precisa subir"}` });
  }
  // Com n feitas e f faltas, n / (n + f) >= taxa quando n >= f * taxa / (1 - taxa).
  const pelaPresenca = pede.presenca ? Math.ceil(Number(((faltas * pede.presenca) / (1 - pede.presenca)).toFixed(6))) : 0;
  const faltam = Math.max(0, pede.feitas - feitas, pelaPresenca - feitas);
  lista.push({ ok: !faltam, text: faltam ? `${faltam === 1 ? "Falta" : "Faltam"} ${missoes(faltam)}${faltas ? " sem nova falta" : ""}` : `${missoes(feitas)} na conta` });
  return lista;
}
/** vagas: [{ funcao, seal, n }] das missões abertas para esta pessoa. */
export const conquistasEspeciais = (ficha, vagas) => Object.entries(CONQUISTAS).map(([id, c]) => {
  const daFuncao = FUNCOES.filter((f) => f.conquista === id);
  const soma = (escolhe) => vagas.filter(escolhe).reduce((t, v) => t + v.n, 0);
  return {
    id, name: c.nome, text: c.texto, ok: ficha.conquistas[id], steps: passos(id, ficha),
    roles: daFuncao.map((f) => ({ id: f.id, name: f.nome, jobs: soma((v) => v.funcao === f.id) })),
    asked: soma((v) => v.seal === id && !daFuncao.some((f) => f.id === v.funcao)),
  };
});
