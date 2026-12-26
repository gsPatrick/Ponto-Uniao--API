/** Um caso em cada fila do painel. Quem usa importa também modo-manual.js. Devolve { l, a, b, turma }. */
import { randomUUID } from "node:crypto";
import { agora } from "../../src/utils/relogio.js";
import { diaEm } from "../../src/utils/tempo.js";
import { modelos as M, novaEmpresa, novaMissao, novoAutonomo, somarDias } from "./index.js";
import { novaTurma } from "./turmas.js";

const HORA = 36e5, hoje = () => diaEm(agora()), dia = (n) => somarDias(hoje(), n);
const pix = (a, extra = {}) => M.Repasse.create({ contaId: a.conta.id, tipo: "semanal", dia: hoje(), centavos: 8000, taxaCentavos: 0, situacao: "enviando", motivo: "", chaveMascarada: "•••4725", idExterno: `pix-${randomUUID()}-1`, ...extra });
const cobranca = (l, extra = {}) => M.Cobranca.create({ empresaId: l.empresa.id, unidadeId: l.unidades[0].id, metodo: "pix", centavos: 10000, codigo: "", situacao: "aberta", idExterno: randomUUID(), venceEm: new Date(+agora() + 24 * HORA), pedidaPorNome: "Sônia", ...extra });
const gateway = async () => ({ provedor: "efi", credencialId: (await M.CredencialGateway.create({ provedor: "efi", ambiente: "teste", valoresCifrados: Buffer.from("x"), finais: {}, contaIndice: "x", certificadoDe: agora(), certificadoAte: agora() })).id });
export async function umEmCada(eq) {
  const l = await novaEmpresa({ nome: "Mercado Sol" }), a = await novoAutonomo({ nome: "Ana Paiva" }), b = await novoAutonomo({ nome: "Bia Reis" }), em = agora(), c = { contaId: a.conta.id };
  const arquivo = (papel) => M.Arquivo.create({ contaId: a.conta.id, papel, mime: "image/jpeg", tamanho: 1, situacao: "pronto" });
  const nova = await M.Conta.create({ tipo: "autonomo", email: "nova@exemplo.com", senhaHash: "x" }), outra = await M.Conta.create({ tipo: "autonomo", email: "outra@exemplo.com", senhaHash: "x" });
  await M.Cadastro.create({ contaId: nova.id, tipo: "autonomo", status: "analise", enviadoEm: em, dados: { nome: "Nova Pessoa" } });
  await M.Cadastro.create({ contaId: outra.id, tipo: "autonomo", status: "recusado", revisao: true, enviadoEm: em, dados: { nome: "Outra Pessoa" } });
  await M.Documento.create({ ...c, tipo: "rg", arquivoId: (await arquivo("doc:rg")).id, situacao: "analise", pedido: false, motivo: "", enviadoEm: em });
  await M.Carteira.create({ ...c, arquivoId: (await arquivo("carteira")).id, funcoes: ["caixa"], situacao: "analise", enviadaEm: em, ate: dia(3) });
  await M.Alerta.create({ ...c, origem: "documento", alvo: randomUUID(), recusa: "adulterado", nota: "x", trava: true, regraVersao: 1, abertoPor: eq.conta.id, abertoEm: em });
  await l.gestor.update({ vinculo: "" });
  const t = await novaTurma(eq), turma = await M.Turma.findByPk(t.id); await turma.update({ inicioEm: new Date(+em - 5 * HORA), fimEm: new Date(+em - 2 * HORA) });
  await M.TurmaInscricao.create({ turmaId: t.id, ...c, situacao: "inscrita", inscritaEm: em, regraVersao: 1 });
  const m = await novaMissao({ empresa: l.empresa, unidade: l.unidades[0], emHoras: -30, vagas: 3, pessoas: [[a.conta, "analise", { acerto: { stage: "revisao", hours: 3 } }], [b.conta, "barrada", { negada: { stage: "revisao" } }]] });
  const pa = await M.Participacao.findOne({ where: c }), m2 = await novaMissao({ empresa: l.empresa, unidade: l.unidades[0], emHoras: -60, pessoas: [[b.conta, "falta"]] }), pb = await M.Participacao.findOne({ where: { missaoId: m2.id } });
  await M.Suspensao.create({ contaId: b.conta.id, participacaoId: pb.id, desde: dia(-1), ate: dia(1), justificativa: { texto: "x" }, regraVersao: 1 });
  const g = await M.Ganho.create({ ...c, participacaoId: pa.id, missaoId: m.id, centavos: 8000, repassePrevisto: dia(3), regraVersao: 1 });
  await M.Retencao.create({ ganhoId: g.id, motivo: "x", situacao: "analise", texto: "", por: eq.conta.id });
  await M.Contestacao.create({ tipo: "ganho", ...c, ganhoId: g.id, motivo: "x", texto: "x", situacao: "analise" });
  await M.Contestacao.create({ tipo: "nota", ...c, participacaoId: pa.id, motivo: "x", texto: "x", situacao: "analise" });
  for (const grupo of ["suporte", "lgpd", "seguro", "conta"]) await M.Pedido.create({ ...c, grupo, tipo: "x", assunto: "x", texto: "x", onde: "", dados: {}, situacao: "enviado", ...(grupo === "lgpd" && { prazo: dia(15) }) });
  await cobranca(l, { informadaEm: em });
  await M.Fatura.create({ empresaId: l.empresa.id, competencia: "2026-10", vencimento: dia(-2), fechadaEm: em, totalCentavos: 5000, taxaCentavos: 0, situacao: "aberta", regraVersao: 1 });
  await (await novaEmpresa({ nome: "Padaria Lua" })).empresa.update({ encerramentoPedidoEm: em });
  await M.ComunidadePerfil.create({ ...c, nome: "Ana", mostra: {} }); await M.ComunidadeItem.create({ ...c, assunto: "conversa", texto: "x", situacao: "analise" });
  await M.Camiseta.create({ ...c, tamanho: "M", modo: "retirada", estado: "pedida" }); await M.Dica.create({ ...c, assunto: "", texto: "x", situacao: "analise" });
  await pix(a); await pix(b, { tipo: "antecipado", previstoEm: new Date(+em - HORA) }); await pix(a, { situacao: "falhou", dia: dia(-7) }); await pix(b, { modo: "automatico", esperaMotivo: "recusa", esperaDesde: em, ...(await gateway()) });
  return { l, a, b, turma };
}
