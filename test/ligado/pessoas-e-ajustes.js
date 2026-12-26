/** O que as páginas Pessoas, Empresas, Cursos, Comunidade, Dicas e Registro do admin mostram no teste ligado. Quem chama é contas.js. */
import { randomUUID } from "node:crypto";
import { modelos as M } from "../apoio/index.js";
import { novaTurma } from "../apoio/turmas.js";
import { trocarSessoesPorRegistros } from "../../src/features/registros-acesso/registros-acesso.service.js";
import { sequelize } from "../../src/models/index.js";
import { agora } from "../../src/utils/relogio.js";
import { diaEm } from "../../src/utils/tempo.js";

const HORA = 36e5, antes = (h) => new Date(+agora() - h * HORA);
/** equipe, ana e bia: contas prontas. autonomo e empresa: os criadores de contas.js. */
export async function semearPessoasEAjustes({ equipe, ana, bia, autonomo, empresa, pix }) {
  // Turmas: uma por vir com gente, uma que terminou e espera a marca, uma cancelada
  const eq = { conta: equipe }, vem = await novaTurma(eq, { name: "Caixa na prática" }), foi = await novaTurma(eq, { name: "Padaria do começo ao fim", curso: "padaria" }), fora = await novaTurma(eq, { name: "Turma que não vai ter" });
  await M.Turma.update({ dia: diaEm(antes(5)), inicioEm: antes(5), fimEm: antes(2) }, { where: { id: foi.id } }); await M.Turma.update({ canceladaEm: antes(3), canceladaMotivo: "O instrutor não pode ir" }, { where: { id: fora.id } });
  for (const [t, c] of [[vem, ana], [foi, ana], [foi, bia]]) await M.TurmaInscricao.create({ turmaId: t.id, contaId: c.id, situacao: "inscrita", inscritaEm: antes(30), regraVersao: 1 });
  // Comunidade: um item que espera, um denunciado, um fora e um perfil parado
  const perfil = (c, nome, mais) => M.ComunidadePerfil.create({ contaId: c.id, nome, mostra: {}, ...mais }), item = (c, texto, mais = {}) => M.ComunidadeItem.create({ contaId: c.id, assunto: "conversa", texto, situacao: "analise", ...mais });
  await perfil(ana, "Ana"); await perfil(bia, "Bia", { situacao: "parado", motivo: "Propaganda ou venda" });
  await item(ana, "Alguém conhece um caminho melhor até o Centro?");
  const denunciada = await item(bia, "Vendo celular usado, me chama.", { situacao: "publicada", publicadoEm: antes(8) });
  await sequelize.query("INSERT INTO comunidade_denuncias (conta_id, item_id, motivo) VALUES (:conta, :item, 'propaganda')", { replacements: { conta: ana.id, item: denunciada.id } });
  await item(bia, "Esta mensagem saiu da Comunidade.", { situacao: "retirada", motivo: "Ofende ou ameaça alguém" });
  for (const [texto, situacao, mais] of [["Leve água e chegue dez minutos antes.", "analise"], ["Pergunte pelo armário na entrada.", "publicada", { assunto: "chegada" }], ["Compre no meu site.", "recusada", { motivo: "Isto é propaganda" }]]) await M.Dica.create({ contaId: ana.id, assunto: "", texto, situacao, ...mais });
  // Contas: uma pessoa para desativar e reativar, uma que excluiu a conta, uma empresa para bloquear e uma que quer encerrar com saldo
  await autonomo("teste-de-conta@exemplo.com", "Tadeu Moreira", pix);
  const saiu = await autonomo("saiu@exemplo.com", "Conta que saiu");
  await M.Sessao.create({ contaId: saiu.id, tipo: "autonomo", tokenHash: randomUUID(), ip: "203.0.113.7", aparelho: "Celular", navegador: "Teste", sistema: "Teste", ultimoAcesso: antes(20) });
  await trocarSessoesPorRegistros(saiu.id); await saiu.update({ excluidaEm: antes(10), email: `excluida-${saiu.id}@exemplo.com` });
  await empresa("bloquear@exemplo.com", "Padaria do Bairro", ["Centro"]);
  const sai = await empresa("encerrar@exemplo.com", "Loja que vai fechar", ["Centro"]);
  await M.Movimento.create({ unidadeId: sai.unidades[0].id, tipo: "recarga", centavos: 8000, por: "Sônia Prates", texto: "Pix", chave: randomUUID(), em: agora() });
  await sai.empresa.update({ encerramentoPedidoEm: antes(4) });
}
