/**
 * npm run demo:semear — enche um banco VAZIO com lojas, pessoas e dois meses de movimento, para mostrar o sistema vivo.
 * Precisa de ADMIN_EMAIL, ADMIN_SENHA (a conta de verdade do dono, que fica depois da limpeza) e DEMO_SENHA (a das contas de exemplo).
 * Não manda e-mail nem notificação. Para apagar tudo: npm run demo:apagar.
 */
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import * as M from "../../src/models/index.js";
import { DOCUMENTOS_LEGAIS, VERSAO_LEGAL } from "../../src/config/regras.js";
import { atualizar } from "../../src/features/conteudo/conteudo-atual.service.js";
import { salvarFoto } from "../../src/features/fotos/foto-guardar.service.js";
import { fecharRepasses } from "../../src/features/ganhos/repasse-semanal.service.js";
import { regrasAgora } from "../../src/features/regras/regras.service.js";
import { papelDaRecarga } from "../../src/features/saldo/recarga-fase.js";
import { criarTurma } from "../../src/features/turmas/turmas-equipe.service.js";
import { guardar } from "../../src/providers/armazenamento/index.js";
import { proximoRepasse } from "../../src/utils/calendario.js";
import { email as campoEmail, senhaNova } from "../../src/utils/campos.js";
import { cifrarTexto, guardarSenha, indice } from "../../src/utils/cripto.js";
import { diaEm, instante, somarDias } from "../../src/utils/tempo.js";
import { baixarFoto, DAS_LOJAS, ELOGIOS, LOJAS, NOVOS, PESSOAS } from "./gente.js";

const HORA = 36e5, AGORA = new Date(), HOJE = diaEm(AGORA), DIAS = 56;
const antes = (h) => new Date(+AGORA - h * HORA), escolher = (l, i) => l[i % l.length];
/** Números com dígito certo, que não são de ninguém conhecido. */
const digito = (n, pesos) => { const r = pesos.reduce((s, p, i) => s + p * n[i], 0) % 11; return r < 2 ? 0 : 11 - r; };
const cpfDe = (i) => { const n = [...String(100200300 + i * 7919)].map(Number); n.push(digito(n, [10, 9, 8, 7, 6, 5, 4, 3, 2])); n.push(digito(n, [11, 10, 9, 8, 7, 6, 5, 4, 3, 2])); return n.join(""); };
const cnpjDe = (i) => { const n = [...`${String(10200300 + i * 6151)}0001`].map(Number); n.push(digito(n, [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2])); n.push(digito(n, [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2])); return n.join(""); };
const papel = (linhas) => sharp({ create: { width: 900, height: 1200, channels: 3, background: "#f4f5f9" } }).composite([{ input: Buffer.from(`<svg width="900" height="1200" font-family="sans-serif" fill="#12235a"><rect x="60" y="60" width="780" height="1080" rx="32" fill="#fff"/>${linhas.map((t, i) => `<text x="120" y="${200 + i * 110}" font-size="${i ? 40 : 56}" font-weight="${i ? 400 : 700}">${t}</text>`).join("")}</svg>`) }]).jpeg().toBuffer();

export async function semear({ adminEmail, adminSenha, demoSenha }) {
  if (await M.Conta.count()) throw new Error("este banco já tem contas. O seed só roda em banco vazio.");
  await atualizar();
  const { versao: regraVersao } = await regrasAgora();
  const [hashAdmin, senhaHash] = await Promise.all([guardarSenha(adminSenha), guardarSenha(demoSenha)]);
  const admin = await M.Conta.create({ tipo: "equipe", email: adminEmail, senhaHash: hashAdmin, emailConfirmadoEm: AGORA, duasEtapas: true, donoEquipe: true, preferencias: { guia: "telas", nome: "Stevenson" } });
  // É esta linha que deixa o demo:apagar rodar.
  await M.Auditoria.create({ contaId: admin.id, acao: "demonstracao.semear", alvo: admin.id, ip: "" });
  const conta = async (tipo, login, mais) => {
    const c = await M.Conta.create({ tipo, email: `${login}@exemplo.com`, senhaHash, emailConfirmadoEm: antes(24 * 70), criadoEm: antes(24 * 70), preferencias: { guia: "telas" }, ...mais });
    await M.Aceite.create({ contaId: c.id, versao: VERSAO_LEGAL, documentos: DOCUMENTOS_LEGAIS[tipo], ip: "" });
    return c;
  };
  const arquivo = async (contaId, nome, conteudo) => { const a = await M.Arquivo.create({ contaId, papel: nome, mime: "image/jpeg", tamanho: conteudo.length, situacao: "pronto" }); await guardar(a.id, conteudo); return a; };
  const evento = (quem, tipo, titulo, texto, h, mais = {}) => M.Evento.create({ ...quem, tipo, titulo, texto, em: antes(h), distribuidoEm: antes(h), ...mais });

  const pessoas = await Promise.all(PESSOAS.map(async ([login, nome, foto, rua, numero, bairro, latitude, longitude, funcoes, bio], i) => {
    const cpf = cpfDe(i), c = await conta("autonomo", login, { cpfCifrado: cifrarTexto(cpf), cpfIndice: indice(cpf), celular: `5199900${String(1000 + i)}`, preferencias: { guia: "telas", funcoes, distancia: "todas", dias: [], meta: 600 } });
    await M.Autonomo.create({ contaId: c.id, nome, apelido: nome.split(" ")[0], bio, experiencias: escolher([["atendimento", "supermercado"], ["estoque"], ["restaurante", "vendas"]], i), transporte: escolher(["moto", "onibus", "carro"], i), cep: "", endereco: `${rua}, ${numero}, ${bairro}`, latitude, longitude, pixTipo: "cpf", pixCifrado: cifrarTexto(cpf), camisetaEm: antes(24 * 60) });
    await salvarFoto({ contaId: c.id }, await baixarFoto(foto), {});
    return { id: c.id, nome, funcoes };
  }));
  console.log(`${pessoas.length} autônomos com foto`);

  const lojas = await Promise.all(LOJAS.map(async (l, i) => {
    const cpf = cpfDe(50 + i), c = await conta("gestor", l.login, { cpfCifrado: cifrarTexto(cpf), cpfIndice: indice(cpf), celular: `5199800${1000 + i}` });
    const e = await M.Empresa.create({ nome: l.nome, razao: `${l.nome} Ltda`, cnpj: cnpjDe(i), telefone: `513300${1000 + i}`, email: c.email, segmento: l.segmento, sobre: l.sobre, desde: somarDias(HOJE, -70), emailFatura: c.email, pagamento: "pix", modo: "saldo" });
    const unidades = [];
    for (const [nome, endereco, latitude, longitude] of l.unidades) unidades.push(await M.Unidade.create({ empresaId: e.id, nome, cep: "", endereco, chegada: "Entre pela porta lateral e procure a gerência.", latitude, longitude }));
    const g = await M.Gestor.create({ empresaId: e.id, contaId: c.id, nome: l.dono, email: c.email, papel: "dono", vinculo: "socio", aceitoEm: antes(24 * 70) });
    await salvarFoto({ contaId: c.id, empresaId: e.id }, await baixarFoto(l.foto), {});
    return { e, g, c, unidades };
  }));
  console.log(`${lojas.length} empresas com foto`);
  const gerente = await conta("gestor", "gerente"); await M.Gestor.create({ empresaId: lojas[0].e.id, unidadeId: lojas[0].unidades[1].id, contaId: gerente.id, nome: "Paulo Menger", email: gerente.email, papel: "gerente", aceitoEm: antes(24 * 40) });

  const missoes = [], lugares = [], ganhos = [], repasses = new Map(), movimentos = [], cobrancas = [], gastoDe = new Map(), notas = { n: 0 };
  /** quando: { dia, min }. gente: [[pessoa, situacao, campos]]. O valor sai do saldo ao publicar, com a taxa de 10%. */
  function missao(loja, unidade, dia, min, horas, funcao, centavos, vagas, gente = [], mais = {}) {
    const inicioEm = instante(dia, min), fimEm = new Date(+inicioEm + horas * HORA), lote = randomUUID(), passou = fimEm < AGORA, valor = centavos * horas, custo = Math.round(valor * 1.1);
    const publicada = new Date(Math.min(+inicioEm - 60 * HORA, +antes(3)));
    const m = { id: randomUUID(), empresaId: loja.e.id, unidadeId: unidade.id, funcao, dia, inicioMin: min, duracaoMin: horas * 60, inicioEm, fimEm, fuso: "America/Sao_Paulo", vagas, valorHoraCentavos: centavos, valorBaseCentavos: centavos, taxaPct: 10, adicional: 0, notas: "Leve um documento com foto. O armário fica na entrada de serviço.", endereco: unidade.endereco, latitude: unidade.latitude, longitude: unidade.longitude,
      exige: null, oferece: escolher([["refeicao"], ["lanche", "armario"], []], missoes.length), codigoCifrado: cifrarTexto(String(100000 + missoes.length * 37)), lote, publicadaPor: loja.g.id, publicadaPorNome: loja.g.nome, pagaAntes: true, sobraEm: passou ? fimEm : null, regraVersao, criadoEm: publicada, ...mais };
    missoes.push(m);
    const debito = custo * vagas; gastoDe.set(unidade.id, (gastoDe.get(unidade.id) ?? 0) + debito);
    movimentos.push({ unidadeId: unidade.id, tipo: "missao", centavos: -debito, por: loja.g.nome, texto: "1 missão publicada", chave: `publicar:${lote}`, em: publicada });
    for (const [p, situacao, campos = {}] of gente) {
      const id = randomUUID(); lugares.push({ id, missaoId: m.id, contaId: p.id, situacao, regraVersao, manual: false, pelaLoja: false, notaPessoaTexto: "", notaLojaTexto: "", criadoEm: new Date(+publicada + HORA), ...campos });
      if (situacao === "falta") movimentos.push({ unidadeId: unidade.id, tipo: "estorno", centavos: custo, texto: "Falta", missaoId: m.id, participacaoId: id, chave: `demo-falta:${id}`, em: fimEm });
      if (situacao !== "finalizada" || !campos.horasOkEm) continue;
      const previsto = proximoRepasse(diaEm(campos.horasOkEm)); let repasseId = null;
      if (previsto < HOJE) {
        const k = `${p.id}:${previsto}`, r = repasses.get(k) ?? { id: randomUUID(), contaId: p.id, dia: previsto, semana: previsto, tipo: "semanal", centavos: 0, taxaCentavos: 0, situacao: "pago", motivo: "", chaveMascarada: "•••", pagoEm: instante(previsto, 11 * 60), regraVersao };
        r.centavos += valor; repasses.set(k, r); repasseId = r.id;
      }
      ganhos.push({ contaId: p.id, participacaoId: id, missaoId: m.id, centavos: valor, repasseId, repassePrevisto: previsto, regraVersao });
    }
    if (!passou || gente.length === vagas) return m;
    movimentos.push({ unidadeId: unidade.id, tipo: "estorno", centavos: custo * (vagas - gente.length), texto: "Lugares que sobraram", missaoId: m.id, chave: `demo-sobra:${m.id}`, em: fimEm });
    return m;
  }
  const fez = (dia, min, horas, conferida) => {
    const i = notas.n++, entrou = instante(dia, min - 5), saiu = instante(dia, min + horas * 60 + 4), ok = conferida ? new Date(+saiu + 2 * HORA) : null;
    return { entradaEm: entrou, saidaEm: saiu, valorCentavos: null, horasOkEm: ok, ...(ok && { notaPessoa: i % 6 === 4 ? 4 : 5, notaPessoaTexto: escolher(ELOGIOS, i), notaPessoaEm: ok, ...(i % 3 && { notaLoja: i % 7 === 2 ? 4 : 5, notaLojaTexto: escolher(DAS_LOJAS, i), notaLojaEm: ok }) }) };
  };
  const VALOR = { caixa: 2000, reposicao: 1800, estoque: 1800, padaria: 1900, hortifruti: 1800, acougue: 2100, limpeza: 1700, atendimento: 1800, carga: 2000 };
  const DA_LOJA = [["caixa", "reposicao", "limpeza"], ["padaria", "atendimento"], ["estoque", "carga", "caixa"], ["hortifruti", "reposicao"], ["acougue", "atendimento"]];
  // O passado: duas ou três missões por dia, cada pessoa em uma só, girando as lojas.
  for (let d = DIAS; d >= 1; d--) {
    const dia = somarDias(HOJE, -d), quantas = d % 3 ? 3 : 2;
    for (let k = 0; k < quantas; k++) {
      const n = d * 3 + k, l = n % 5, loja = lojas[l], u = escolher(loja.unidades, d), funcao = escolher(DA_LOJA[l], n), min = escolher([480, 540, 780, 840], n), horas = escolher([4, 6, 5, 8], n);
      const quem = [pessoas[(n * 5) % 12], ...(n % 4 === 0 ? [pessoas[(n * 5 + 3) % 12]] : [])], conferida = d > 1;
      missao(loja, u, dia, min, horas, funcao, VALOR[funcao], quem.length, quem.map((p, i) => (n % 47 === 5 && i === 0 && d > 32 ? [p, "falta", { faltaEm: instante(dia, min + 60) }] : [p, "finalizada", { ...fez(dia, min, horas, conferida), valorCentavos: VALOR[funcao] * horas }])));
    }
  }
  // Agora: uma missão em andamento, com quem entrou e quem ainda não.
  for (const [i, cursos] of [[2, ["padaria"]], [5, ["acougue"]], [9, ["padaria"]], [0, ["caixa"]]]) for (const curso of cursos) await M.CursoFeito.create({ contaId: pessoas[i].id, curso, em: antes(24 * 50) });
  const [ana, bruno, clara, diego, elisa, felipe, gabriela, helena, ivan, julia, lucas] = pessoas, [bom, trigo, tres, colheita, pampa] = lojas;
  const inicio = new Date(Math.floor((+AGORA - HORA) / HORA) * HORA), diaJa = diaEm(inicio), minJa = Math.round((inicio - instante(diaJa, 0)) / 6e4);
  missao(bom, bom.unidades[0], diaJa, minJa, 4, "caixa", 2000, 3, [[gabriela, "presente", { entradaEm: new Date(+inicio - 5 * 6e4) }], [diego, "presente", { entradaEm: new Date(+inicio + 3 * 6e4) }], [helena, "confirmada"]]);
  // Os próximos dias: com gente, com lugar e lotadas.
  const vem = (l, u, d, min, h, f, v, g) => missao(l, l.unidades[u], somarDias(HOJE, d), min, h, f, VALOR[f], v, g.map((p) => [p, "reservada"]));
  vem(bom, 0, 1, 540, 6, "caixa", 3, [ana, felipe]); vem(trigo, 0, 1, 360, 5, "padaria", 2, [clara]); vem(tres, 0, 1, 480, 8, "estoque", 4, [bruno, lucas]); vem(colheita, 0, 1, 420, 4, "hortifruti", 1, [elisa]);
  vem(bom, 1, 2, 780, 5, "reposicao", 2, [ivan]); vem(pampa, 0, 2, 540, 6, "acougue", 1, []); vem(tres, 1, 2, 480, 6, "carga", 3, [bruno]); vem(trigo, 0, 2, 840, 4, "atendimento", 2, [julia]);
  vem(bom, 0, 3, 480, 8, "limpeza", 2, []); vem(colheita, 0, 3, 420, 5, "reposicao", 2, [helena]); vem(tres, 0, 3, 780, 6, "caixa", 3, [ana]);
  vem(pampa, 0, 4, 540, 4, "atendimento", 1, []); vem(bom, 1, 4, 540, 6, "caixa", 2, []); vem(trigo, 0, 4, 360, 5, "padaria", 1, []);
  // As recargas cobrem o que foi gasto, e sobra saldo para ele publicar.
  for (const { e, g, unidades } of lojas) for (const u of unidades) {
    const parte = Math.ceil(((gastoDe.get(u.id) ?? 0) + 180000) / 3 / 10000) * 10000;
    for (const [i, d] of [62, 34, 9].entries()) {
      const id = randomUUID(), em = antes(24 * d);
      cobrancas.push({ id, empresaId: e.id, unidadeId: u.id, metodo: "pix", centavos: i ? parte : parte * 2, codigo: "", situacao: "paga", idExterno: randomUUID(), venceEm: new Date(+em + 24 * HORA), pagaEm: em, recebidoCentavos: i ? parte : parte * 2, informadaEm: em, conferidaEm: em, conferidaPor: admin.id, pedidaPor: g.id, pedidaPorNome: g.nome, criadoEm: em, regraVersao });
      movimentos.push({ unidadeId: u.id, tipo: "recarga", centavos: i ? parte : parte * 2, por: g.nome, texto: "Pix", chave: `recarga:${id}`, em });
    }
  }
  for (const [Modelo, linhas] of [[M.Missao, missoes], [M.Participacao, lugares], [M.Repasse, [...repasses.values()]], [M.Ganho, ganhos], [M.Cobranca, cobrancas], [M.Movimento, movimentos]]) for (let i = 0; i < linhas.length; i += 200) await Modelo.bulkCreate((Modelo === M.Movimento ? linhas.map((l) => ({ por: "", detalhe: "", ...l })) : linhas).slice(i, i + 200));
  console.log(`${missoes.length} missões, ${ganhos.length} ganhos, ${repasses.size} Pix já feitos`);

  // O que espera a equipe: cadastros, documento, recarga com comprovante, conversas e camisetas.
  const exemplo = await papel(["DOCUMENTO", "Imagem de exemplo", "Sem valor", "Ponto União"]);
  for (const [i, [login, nome, foto]] of NOVOS.entries()) {
    const cpf = cpfDe(80 + i), c = await conta("autonomo", login, { cpfCifrado: cifrarTexto(cpf), cpfIndice: indice(cpf), preferencias: {} }), [primeiro] = nome.split(" ");
    await M.Cadastro.create({ contaId: c.id, tipo: "autonomo", status: "analise", max: 9, enviadoEm: antes(5 + i * 20), dados: { nome, nascimento: "1998-04-12", mae: `Mãe de ${primeiro}`, celular: `5199700100${i}`, cep: "", rua: "Rua Bento Gonçalves", numero: String(300 + i), complemento: "", bairro: "Centro", cidade: "Novo Hamburgo", uf: "RS", transporte: "onibus", experiencias: ["atendimento"], funcoes: ["caixa", "limpeza"], pixTipo: "cpf" } });
    await arquivo(c.id, "frente", exemplo); await arquivo(c.id, "verso", exemplo); await arquivo(c.id, "selfie", await sharp(await baixarFoto(foto)).jpeg().toBuffer());
  }
  const dona = await conta("gestor", "farmacia", { preferencias: {} });
  await M.Cadastro.create({ contaId: dona.id, tipo: "empresa", status: "analise", max: 9, enviadoEm: antes(8), cnpj: cnpjDe(40), dados: { nome: "Farmácia Bem Cuidar", razao: "Farmácia Bem Cuidar Ltda", segmento: "farmacia", telefone: "5133002000", cep: "", rua: "Rua Independência", numero: "1200", complemento: "", bairro: "Centro", cidade: "São Leopoldo", uf: "RS", unidade: "Matriz", respNome: "Olga Prates", respCpf: cpfDe(90), respCelular: "51997002000", vinculo: "socio", gestores: [], emailFatura: "", pagamento: "pix", limite: "0" } });
  for (const nome of ["contrato", "frente", "verso", "selfie"]) await arquivo(dona.id, nome, exemplo);
  await M.Documento.create({ contaId: bruno.id, tipo: "endereco", arquivoId: (await arquivo(bruno.id, "doc:endereco", exemplo)).id, situacao: "analise", pedido: false, motivo: "", enviadoEm: antes(6) });
  const recarga = async (l, u, centavos, h) => {
    const r = await M.Cobranca.create({ empresaId: l.e.id, unidadeId: l.unidades[u].id, metodo: "pix", centavos, codigo: "", situacao: "aberta", idExterno: randomUUID(), venceEm: antes(-24), informadaEm: antes(h), pedidaPor: l.g.id, pedidaPorNome: l.g.nome, regraVersao });
    await arquivo(l.c.id, papelDaRecarga(r.id), await papel(["Comprovante Pix", `Valor: R$ ${(centavos / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}`, `De: ${l.e.nome}`, "Para: Ponto União", "Imagem de exemplo"]));
  };
  await recarga(trigo, 0, 80000, 2); await recarga(tres, 1, 150000, 20);
  const conversa = async (quem, tipo, assunto, texto, h) => { const p = await M.Pedido.create({ contaId: quem, grupo: "suporte", tipo, assunto, texto, onde: "", dados: {}, situacao: "enviado", esperaDesde: antes(h), criadoEm: antes(h) }); await M.Mensagem.create({ pedidoId: p.id, de: "voce", contaId: quem, texto, automatica: false, criadoEm: antes(h) }); };
  await conversa(elisa.id, "pagamento", "Dúvida sobre o Pix", "Oi! Se eu trabalhar na quinta, recebo nesta semana ou na outra?", 3);
  await conversa(pampa.c.id, "missao", "Publicar para o fim de semana", "Consigo publicar duas funções no mesmo horário?", 7);
  await M.Autonomo.update({ camisetaEm: null }, { where: { contaId: [ivan, julia, lucas].map((p) => p.id) } }); // esperam a camiseta: sem ela, o check-in não abre
  for (const [i, p] of [ivan, julia, lucas].entries()) await M.Camiseta.create({ contaId: p.id, tamanho: escolher(["M", "G", "P"], i), modo: "retirada", estado: "pedida" });
  const turma = await criarTurma(admin, { name: "Caixa na prática", text: "Uma manhã para aprender a abrir, operar e fechar o caixa.", curso: "caixa", place: "Avenida Pedro Adams Filho, 4210, Novo Hamburgo", how: "Leve um documento com foto.", date: somarDias(HOJE, 6), start: 9, hours: 3 }, "");
  for (const p of [ivan, helena]) await M.TurmaInscricao.create({ turmaId: turma.id, contaId: p.id, situacao: "inscrita", inscritaEm: antes(30), regraVersao });
  for (const [p, texto, situacao] of [[clara, "Chegue dez minutos antes para guardar suas coisas com calma.", "publicada"], [felipe, "Pergunte pelo armário na entrada.", "publicada"], [gabriela, "Leve água e use calçado fechado.", "analise"]]) await M.Dica.create({ contaId: p.id, assunto: "", texto, situacao });
  await evento({ contaId: ana.id }, "horas", "Horas confirmadas", "A loja confirmou as suas horas e o valor já está nos seus ganhos.", 26);
  await evento({ contaId: ana.id }, "lembrete", "Missão amanhã", "Mercado Bom Vale, Centro, às 9h. Confirme a sua presença.", 2);
  await evento({ empresaId: bom.e.id, permissao: "missoes" }, "chegou", "Diego chegou", "Entrou em Operador de caixa, na unidade Centro.", 1);
  // Os Pix que vencem hoje entram na lista do dono, como entrariam sozinhos.
  await fecharRepasses();
  return { pessoas: pessoas.length, lojas: lojas.length, missoes: missoes.length };
}

if (import.meta.url === `file://${process.argv[1]?.replaceAll(" ", "%20")}`) {
  try {
    const e = process.env;
    if (!e.ADMIN_EMAIL || !e.ADMIN_SENHA || !e.DEMO_SENHA) throw new Error("faltam ADMIN_EMAIL, ADMIN_SENHA e DEMO_SENHA.");
    console.log("Pronto.", await semear({ adminEmail: campoEmail.parse(e.ADMIN_EMAIL), adminSenha: senhaNova.parse(e.ADMIN_SENHA), demoSenha: senhaNova.parse(e.DEMO_SENHA) }));
  } catch (e) { console.error("Não deu para semear:", e.issues?.[0]?.message ?? e.parent?.message ?? e.message, e.parent?.detail ?? "", e.stack?.split("\n").find((l) => l.includes("demonstracao")) ?? ""); process.exitCode = 1; }
  await M.sequelize.close(); process.exit();
}
