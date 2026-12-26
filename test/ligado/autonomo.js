/** O que as telas do autônomo precisam encontrar além das contas comuns: uma conta por situação do dia, para um teste não mexer no do outro. */
import { randomUUID } from "node:crypto";
import { modelos as M, novaMissao } from "../apoio/index.js";
import { agora } from "../../src/utils/relogio.js";
import { diaEm, somarDias } from "../../src/utils/tempo.js";

const daqui = (horas) => new Date(agora().getTime() + horas * 36e5);
/** autonomo: o criador de contas.js. loja: { empresa, unidades } da empresa comum. Código de todas as missões: 123456. */
export async function semearAutonomo({ autonomo, empresa, loja, passado, pix }) {
  const [centro] = loja.unidades, conta = (nome, quem) => autonomo(`${nome}@exemplo.com`, quem, { ...pix, endereco: "Rua Exemplo, 10, Centro", cep: "01001000" });
  const missao = (emHoras, mais) => novaMissao({ empresa: loja.empresa, unidade: centro, emHoras, taxaPct: 10, notas: "Procure a Sônia na entrada.", vagas: 1, ...mais });
  await missao(0.2, { pessoas: [[await conta("dia-entra", "Célia Ramos"), "confirmada"]] });
  await missao(-3.95, { pessoas: [[await conta("dia-sai", "Davi Moraes"), "presente", { entradaEm: daqui(-3.95) }]] });
  await missao(-6, { pessoas: [[await conta("dia-horas", "Elza Prado"), "presente", { entradaEm: daqui(-6) }]] });
  const parada = await conta("dia-pausa", "Fausto Reis"), faltou = await missao(-20, { pessoas: [[parada, "falta"]] });
  const p = await M.Participacao.findOne({ where: { missaoId: faltou.id } }), hoje = diaEm(agora());
  await M.Suspensao.create({ contaId: parada.id, participacaoId: p.id, desde: hoje, ate: somarDias(hoje, 3), regraVersao: 1 });
  await conta("dia-faz", "Gilda Rocha"); // sem histórico: os testes de perfil, documentos, camiseta, ajuda e turma mexem nela
  for (let i = 0; i < 3; i++) await missao(96 + i * 24, { funcao: "caixa", vagas: 5 });
  await semearFuncoes({ conta, empresa, passado });
}
/** Uma conta por função do autônomo, com loja própria (loja-dia@exemplo.com): quem responde pela loja é ela. Provas em FRONT/test/ligado/autonomo-*.spec.js. */
async function semearFuncoes({ conta, empresa, passado }) {
  const { empresa: dona, unidades: [praca] } = await empresa("loja-dia@exemplo.com", "Mercado da Praça", ["Praça"]);
  await M.Movimento.create({ unidadeId: praca.id, tipo: "recarga", centavos: 500000, por: "Sônia Prates", texto: "Pix", chave: randomUUID(), em: agora() });
  const missao = (emHoras, pessoas, mais) => novaMissao({ empresa: dona, unidade: praca, emHoras, taxaPct: 10, vagas: 1, pessoas, ...mais });
  await missao(6, [[await conta("faz-presenca", "Hugo Leal"), "reservada"]]);
  for (const [nome, quem] of [["faz-manual", "Iara Melo"], ["faz-atraso", "João Brito"], ["faz-negada", "Kátia Luz"], ["faz-negada2", "Lauro Dias"], ["faz-fila", "Mara Souza"]]) await missao(0.2, [[await conta(nome, quem), "confirmada"]]);
  for (const [nome, quem] of [["faz-extra", "Nilo Castro"], ["faz-extra2", "Olga Pires"]]) await missao(-1, [[await conta(nome, quem), "presente", { entradaEm: daqui(-1) }]]);
  for (const [nome, quem] of [["faz-aceita", "Paulo Nery"], ["faz-revisao", "Quésia Lins"]]) await missao(-6, [[await conta(nome, quem), "presente", { entradaEm: daqui(-6) }]]);
  await missao(30, [[await conta("faz-lugar", "Raul Teles"), "reservada"]]);
  await missao(32, [], { funcao: "reposicao", vagas: 4 });
  await missao(34, [], { funcao: "reposicao", vagas: 3 }); // a loja cancela no meio do teste
  for (const [nome, quem] of [["faz-lista", "Sara Viana"], ["faz-ajustes", "Tito Lemos"], ["faz-aparelhos", "Úrsula Reis"], ["faz-documento", "Vera Campos"], ["faz-sai", "Wilson Braga"], ["faz-perfil", "Yara Matos"]]) await conta(nome, quem);
  await passado({ loja: dona, unidade: praca, pessoa: await conta("faz-ganhos", "Zeca Fontes"), quantas: 8 });
  const novos = await conta("faz-termos", "Abel Rocha"); await M.Aceite.destroy({ where: { contaId: novos.id } });
}
