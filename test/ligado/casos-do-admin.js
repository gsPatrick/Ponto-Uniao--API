/** Os casos que o volume comum não tem, para usar cada botão do painel até o fim: POST /semear?volume=casos. O comum não ganha estas linhas porque outros testes ligados contam as dele. */
import { randomUUID } from "node:crypto";
import { modelos as M, novaEmpresa, novaMissao, novoAutonomo } from "../apoio/index.js";
import { agora } from "../../src/utils/relogio.js";
import { diaEm } from "../../src/utils/tempo.js";
import { semearContas } from "./contas.js";
import { pdf } from "./dia-e-dinheiro.js";
import { guardar } from "../../src/providers/armazenamento/index.js";

const antes = (h) => new Date(+agora() - h * 36e5);
export async function semearCasos() {
  await semearContas();
  const loja = await novaEmpresa({ nome: "Casa Norte", pagamento: "pix", modo: "saldo" }), [u] = loja.unidades;
  await M.Movimento.create({ unidadeId: u.id, tipo: "recarga", centavos: 100000, por: "Sônia", texto: "Pix", chave: randomUUID(), em: antes(80) });
  // Suspeita em quem tem missão marcada: duas pagas pelo saldo da loja
  const hugo = await novoAutonomo({ nome: "Hugo Braga" }), a = await M.Arquivo.create({ contaId: hugo.conta.id, papel: "doc:identidade", mime: "application/pdf", tamanho: 1, situacao: "pronto" }); await guardar(a.id, pdf(1));
  await M.Documento.create({ contaId: hugo.conta.id, tipo: "identidade", arquivoId: a.id, situacao: "analise", pedido: false, motivo: "", enviadoEm: agora() });
  for (const h of [50, 98]) await novaMissao({ empresa: loja.empresa, unidade: u, emHoras: h, vagas: 1, taxaPct: 10, pagaAntes: true, pessoas: [[hugo.conta, "reservada"]] });
  // Conta desativada de fato que pediu revisão
  const iris = await novoAutonomo({ nome: "Íris Melo" }); await iris.conta.update({ situacao: "desativada", motivo: "Dois cadastros com o mesmo rosto." });
  await M.Pedido.create({ contaId: iris.conta.id, grupo: "conta", tipo: "revisao", assunto: "Revisão da conta", texto: "É engano, sou uma pessoa só.", onde: "", dados: {}, situacao: "enviado" });
  // Ganho em três meses, e a cobrança de uma missão contestada pela loja
  const f = await M.Fatura.create({ empresaId: loja.empresa.id, competencia: diaEm(antes(24 * 35)).slice(0, 7), vencimento: diaEm(antes(-72)), fechadaEm: antes(48), totalCentavos: 8800, taxaCentavos: 800, situacao: "aberta", regraVersao: 1 });
  for (const [i, d] of [3, 35, 66].entries()) {
    const m = await novaMissao({ empresa: loja.empresa, unidade: u, emHoras: -24 * d, taxaPct: 10, pessoas: [[iris.conta, "finalizada", { valorCentavos: 8000, entradaEm: antes(24 * d), saidaEm: antes(24 * d - 4), horasOkEm: antes(24 * d - 5) }]] });
    if (i !== 1) continue;
    const p = await M.Participacao.findOne({ where: { missaoId: m.id } }), item = await M.FaturaItem.create({ faturaId: f.id, missaoId: m.id, participacaoId: p.id, minutos: 240, centavos: 8800, texto: "" });
    await M.Contestacao.create({ tipo: "fatura", contaId: loja.conta.id, empresaId: loja.empresa.id, faturaId: f.id, faturaItemId: item.id, motivo: "Saiu cedo", texto: "A pessoa saiu uma hora antes.", situacao: "analise" });
  }
  // Cadastro de empresa esperando, com os papéis que ela envia
  const dona = await M.Conta.create({ tipo: "gestor", email: "padaria-nova@exemplo.com", senhaHash: "x", emailConfirmadoEm: agora() });
  await M.Cadastro.create({ contaId: dona.id, tipo: "empresa", status: "analise", enviadoEm: antes(5), cnpj: "11444777000161", dados: { nome: "Padaria Nova", razao: "Padaria Nova Ltda", cep: "01001000", rua: "Praça da Sé", numero: "100", complemento: "", bairro: "Sé", cidade: "São Paulo", uf: "SP", unidade: "Matriz",
    respNome: "Olga Prates", respCpf: "529.982.247-25", respCelular: "11987654321", vinculo: "socio", gestores: [], emailFatura: null, pagamento: "pix", limite: "0" } });
  for (const papel of ["contrato", "frente", "verso", "selfie"]) { const x = await M.Arquivo.create({ contaId: dona.id, papel, mime: "application/pdf", tamanho: 1, situacao: "pronto" }); await guardar(x.id, pdf(1)); }
}
