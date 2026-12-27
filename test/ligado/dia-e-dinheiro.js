/** O que as 16 páginas do dia a dia e do dinheiro do admin mostram no teste ligado: um caso em cada fila, com textos de gente e arquivos de verdade. Quem chama é contas.js. */
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { modelos as M, novaEmpresa, novaMissao, novoAutonomo } from "../apoio/index.js";
import { umEmCada } from "../apoio/um-em-cada-fila.js";
import { papelDaRecarga } from "../../src/features/saldo/recarga-fase.js";
import { guardar } from "../../src/providers/armazenamento/index.js";
import { agora } from "../../src/utils/relogio.js";

const antes = (h) => new Date(+agora() - h * 36e5);
const foto = (largura, altura, cor) => sharp({ create: { width: largura, height: altura, channels: 3, background: cor } }).composite([{ input: Buffer.from(`<svg width="${largura}" height="${altura}"><text x="50%" y="50%" text-anchor="middle" font-size="${Math.min(largura, altura) / 9}" fill="white">${largura} x ${altura}</text></svg>`) }]).jpeg({ quality: 70 }).toBuffer();
/** Um PDF com n páginas, escrito à mão: o bastante para o leitor do site abrir. */
export function pdf(n) {
  const partes = [`1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj`, `2 0 obj<</Type/Pages/Count ${n}/Kids[${Array.from({ length: n }, (_, i) => `${4 + i * 2} 0 R`).join(" ")}]>>endobj`, "3 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj"];
  for (let i = 0; i < n; i++) { const t = `BT /F1 40 Tf 80 700 Td (Pagina ${i + 1} de ${n}) Tj ET`; partes.push(`${4 + i * 2} 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Resources<</Font<</F1 3 0 R>>>>/Contents ${5 + i * 2} 0 R>>endobj`, `${5 + i * 2} 0 obj<</Length ${t.length}>>stream\n${t}\nendstream endobj`); }
  let corpo = "%PDF-1.4\n"; const onde = partes.map((p) => { const x = corpo.length; corpo += `${p}\n`; return x; }), fim = corpo.length;
  return Buffer.from(`${corpo}xref\n0 ${partes.length + 1}\n0000000000 65535 f \n${onde.map((x) => `${String(x).padStart(10, "0")} 00000 n \n`).join("")}trailer<</Size ${partes.length + 1}/Root 1 0 R>>\nstartxref\n${fim}\n%%EOF`, "latin1");
}
async function arquivo(contaId, papel, conteudo, mime = "image/jpeg") {
  const a = await M.Arquivo.create({ contaId, papel, mime, tamanho: conteudo?.length ?? 1, situacao: "pronto" });
  if (conteudo) await guardar(a.id, conteudo); // sem conteúdo: o banco aponta para um arquivo que sumiu
  return a;
}
export async function semearDiaEDinheiro({ equipe }) {
  const { l, a, b } = await umEmCada({ conta: equipe }), [u] = l.unidades, em = agora();
  const [pe, deitada, enorme] = await Promise.all([foto(900, 1400, "#355"), foto(1400, 800, "#553"), foto(6000, 4500, "#535")]);
  // Textos de gente no lugar do "x"
  const texto = { suporte: ["Pagamento", "O meu Pix não caiu ainda."], lgpd: ["Quero uma cópia dos meus dados", "Preciso de tudo que vocês guardam sobre mim."], seguro: ["Me machuquei na missão", "Escorreguei no corredor e torci o pé."], conta: ["Revisão da conta", "Acho que foi engano."] };
  for (const p of await M.Pedido.findAll({ where: { contaId: a.conta.id } })) await p.update({ assunto: texto[p.grupo][0], texto: texto[p.grupo][1], ...(p.grupo === "conta" && { tipo: "revisao" }), ...(p.grupo === "lgpd" && { tipo: "copia" }), ...(p.grupo === "seguro" && { tipo: "acidente" }) });
  await M.Contestacao.update({ motivo: "Faltaram horas", texto: "Trabalhei uma hora a mais.", valorCentavos: null }, { where: { contaId: a.conta.id, tipo: "ganho" } }).catch(() => {});
  await M.Contestacao.update({ motivo: "Não foi o que aconteceu", texto: "Cheguei no horário." }, { where: { contaId: a.conta.id, tipo: "nota" } });
  for (const p of await M.Participacao.findAll({ where: { contaId: a.conta.id, situacao: "analise" } })) await p.update({ notaPessoa: 2, notaPessoaTexto: "Chegou tarde.", notaPessoaEm: antes(20), acerto: { stage: "revisao", from: "09:00", to: "13:00", hours: 4, text: "Cheguei no horário.", offer: { from: "09:00", to: "12:00", hours: 3, text: "Saiu antes." } } });
  for (const p of await M.Participacao.findAll({ where: { contaId: b.conta.id, situacao: "barrada" } })) await p.update({ negada: { stage: "revisao", reason: "cadastro", text: "Não acharam meu nome na lista.", reply: "Ninguém se apresentou." } });
  await M.Suspensao.update({ justificativa: { text: "Fui ao médico." }, inicioEm: antes(20), fimEm: antes(-40) }, { where: { contaId: b.conta.id } });
  await M.Retencao.update({ motivo: "Horas em conferência" }, { where: { por: equipe.id } });
  await M.Alerta.update({ nota: "As datas não batem." }, { where: { contaId: a.conta.id } });
  // A credencial da fila tem valores que não abrem: desligada, a tela da Efí começa do zero, como em um sistema novo
  await M.CredencialGateway.update({ situacao: "desligada", valoresCifrados: null, desligadaEm: agora(), motivo: "Exemplo." }, { where: { situacao: "rascunho" } });
  // Cadastros com arquivos: foto em pé, deitada e enorme
  const nova = await M.Conta.findOne({ where: { email: "nova@exemplo.com" } }), c = await M.Cadastro.findByPk(nova.id);
  await c.update({ dados: { ...c.dados, nome: "Nina Prado", nascimento: "1998-04-12", mae: "Célia Prado", celular: "11987654321", rua: "Rua das Flores", numero: "10", bairro: "Centro", cidade: "São Paulo", uf: "SP", cep: "01001000", funcoes: ["caixa", "limpeza"] } });
  for (const [papel, x] of [["frente", deitada], ["verso", enorme], ["selfie", pe], ["doc:identidade", deitada], ["doc:selfie", pe], ["doc:endereco", enorme]]) await arquivo(nova.id, papel, x);
  // Documentos: um PDF de uma página, um de várias com o anterior para comparar, e um que sumiu do armazenamento
  await M.Documento.destroy({ where: { contaId: a.conta.id } });
  const doc = async (pessoa, tipo, x, mime, mais = {}) => M.Documento.create({ contaId: pessoa.conta.id, tipo, arquivoId: (await arquivo(pessoa.conta.id, `doc:${tipo}`, x, mime)).id, situacao: "analise", pedido: false, motivo: "", enviadoEm: em, ...mais });
  const caio = await novoAutonomo({ nome: "Caio Torres" }), rita = await novoAutonomo({ nome: "Rita Lopes" }), davi = await novoAutonomo({ nome: "Davi Nunes" });
  await doc(a, "endereco", pdf(1), "application/pdf");
  await doc(caio, "identidade", pdf(5), "application/pdf", { anteriores: [(await arquivo(caio.conta.id, "doc:identidade", pe)).id] });
  await doc(rita, "endereco", null);
  for (const k of await M.Carteira.findAll({ where: { contaId: a.conta.id } })) await guardar(k.arquivoId, pe);
  // Dinheiro: comprovante em foto e em PDF, saldo baixo, saldo parado e uma recarga que ninguém informou
  const recarga = async (x, mime, mais = {}) => { const r = await M.Cobranca.create({ empresaId: l.empresa.id, unidadeId: u.id, metodo: "pix", centavos: 25000, codigo: "", situacao: "aberta", idExterno: randomUUID(), venceEm: antes(-24), pedidaPorNome: "Sônia", informadaEm: em, ...mais }); if (mime) await arquivo(l.conta?.id ?? l.gestor.contaId, papelDaRecarga(r.id), x, mime); return r; };
  await recarga(pe, "image/jpeg"); await recarga(pdf(2), "application/pdf", { centavos: 30000 }); await recarga(null, "image/jpeg", { centavos: 35000 }); await recarga(null, "", { centavos: 40000, informadaEm: null });
  await M.Movimento.create({ unidadeId: u.id, tipo: "recarga", centavos: 90000, por: "Sônia", texto: "Pix", chave: randomUUID(), em: antes(50) });
  const lua = await novaEmpresa({ nome: "Empório da Vila", pagamento: "pix", modo: "saldo" }); await M.Movimento.create({ unidadeId: lua.unidades[0].id, tipo: "recarga", centavos: 500, por: "Sônia", texto: "Pix", chave: randomUUID(), em: antes(50) });
  // Missões: uma de agora com alguém que não chegou, uma por vir com lugar, uma cancelada e uma que terminou
  await novaMissao({ empresa: l.empresa, unidade: u, emHoras: -1, vagas: 3, taxaPct: 10, pessoas: [[davi.conta, "confirmada"], [caio.conta, "presente", { entradaEm: antes(1) }]] });
  await novaMissao({ empresa: l.empresa, unidade: u, emHoras: 30, vagas: 4, funcao: "estoque", taxaPct: 10, pessoas: [[rita.conta, "reservada"]] });
  await novaMissao({ empresa: l.empresa, unidade: u, emHoras: -70, funcao: "limpeza", taxaPct: 10, canceladaEm: antes(90), canceladaMotivo: "Não preciso mais" });
  await novaMissao({ empresa: l.empresa, unidade: u, emHoras: -90, taxaPct: 10, pessoas: [[davi.conta, "falta", { faltaEm: antes(88) }], [rita.conta, "finalizada", { valorCentavos: 8000, entradaEm: antes(90), saidaEm: antes(86) }]] });
  for (const p of [rita, davi]) await M.Camiseta.create({ contaId: p.conta.id, tamanho: "G", modo: "retirada", estado: "pedida" });
}
