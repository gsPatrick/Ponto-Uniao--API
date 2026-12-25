/** Todo aviso que sai de verdade, lido como a pessoa lê: na tela, no celular e no e-mail. */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { after, before, beforeEach, test } from "node:test";
import * as prontos from "../../src/features/avisos/avisos-prontos.service.js";
import { distribuir } from "../../src/features/avisos/avisos-distribuir.service.js";
import { entregar } from "../../src/features/avisos/avisos-entregar.service.js";
import { avisarFim } from "../../src/features/tarefas/fim-da-missao.service.js";
import { avisarVagas, lembrar, pedirPresenca } from "../../src/features/tarefas/lembretes.service.js";
import { avisarLimites } from "../../src/features/tarefas/limite-do-mes.service.js";
import { avisarSaldoBaixo } from "../../src/features/tarefas/saldo-baixo.service.js";
import { tirarSemConfirmacao } from "../../src/features/tarefas/sem-confirmacao.service.js";
import { enviados } from "../../src/providers/email/index.js";
import { adiantar, agora } from "../../src/utils/relogio.js";
import { descer, limpar, modelos as M, novaEmpresa, novaMissao, novoAutonomo, subir } from "../apoio/index.js";
import { falaDaTaxa, sujeira } from "../apoio/texto-limpo.js";

const H = 36e5;
before(subir); after(descer); beforeEach(limpar);
const conferir = (texto, onde, autonomo) => { assert.deepEqual(sujeira(texto), [], onde); if (autonomo) assert(!falaDaTaxa(texto), `${onde}: fala da taxa da empresa`); };

// 25/12/2026: padrão do dono. Um dado que falta não pode virar "undefined", valor vazio ou data sem dia no aviso.
test("nenhum aviso das tarefas, do dinheiro e da suspensão sai com sobra de código, valor vazio ou data vazia", async () => {
  const { empresa, unidades: [unidade], n } = await novaEmpresa({ limiteCentavos: 9000 }); const [a, b] = [await novoAutonomo({ nome: "Marina Alves" }), await novoAutonomo({ nome: "Caio Reis" })];
  const longe = await novaMissao({ empresa, unidade, emHoras: 30, vagas: 3, taxaPct: 10, pessoas: [[a.conta, "reservada"], [b.conta, "confirmada"]] });
  await novaMissao({ empresa, unidade, emHoras: 12, vagas: 3, taxaPct: 10, pessoas: [[a.conta, "presente", { entradaEm: agora() }]] });
  await M.sequelize.query("UPDATE missoes SET criado_em = now() - interval '3 days'"); await M.sequelize.query("UPDATE participacoes SET criado_em = now() - interval '3 days'");
  await M.Movimento.create({ unidadeId: unidade.id, tipo: "recarga", centavos: 100, texto: "x", chave: "r", em: agora() });
  const vai = (fazer) => M.sequelize.transaction(fazer), c = { id: "c1", empresaId: empresa.id, unidadeId: unidade.id };
  await vai((t) => prontos.avisarPixFeito({ id: "r1", idExterno: "x1", contaId: a.conta.id, tipo: "semanal" }, t)); await vai((t) => prontos.avisarPixFeito({ id: "r2", idExterno: "x2", contaId: a.conta.id, tipo: "antecipado" }, t)); await vai((t) => prontos.avisarPixDevolvido({ contaId: a.conta.id }, "r1:1", t));
  await vai((t) => prontos.avisarSuspensao({ conta: b.conta.id, por: "falta", ate: new Date(agora().getTime() + 24 * H), missao: longe, chave: "s1" }, t));
  await vai((t) => prontos.avisarRecargaConfirmada(c, t)); for (const motivo of ["", undefined, "Não caiu nada em 24/12."]) await vai((t) => prontos.avisarRecargaRecusada({ ...c, id: `c${motivo}` }, motivo, t));
  for (let h = 0; h <= 36; h += 3) { for (const tarefa of [pedirPresenca, lembrar, avisarVagas, avisarFim, avisarLimites, avisarSaldoBaixo, tirarSemConfirmacao]) await tarefa(); adiantar(3 * H); }

  const eventos = await M.Evento.findAll(), tipos = new Set(eventos.map((e) => e.tipo));
  for (const t of ["presenca", "lembrete", "vagas", "responder", "limite", "saldoBaixo", "suspensao", "desistiu", "recarga", "pix", "pixVoltou", "antecipacao"]) assert(tipos.has(t), `faltou provar o tipo ${t}: ${[...tipos]}`);
  for (const e of eventos) for (const t of [e.titulo, e.texto]) conferir(t, `${e.tipo}: ${t}`, !!e.contaId);
  for (const [quem, autonomo] of [[a.n, true], [b.n, true], [n, false]]) for (const x of (await quem.get("/v1/avisos")).corpo.itens) for (const t of [x.title, x.text]) conferir(t, `sino ${x.kind}: ${t}`, autonomo);
  enviados.length = 0; for (let i = 0; i < 6; i++) { while (await distribuir()); await entregar(); adiantar(3 * H); }
  assert(enviados.length > 3, "os e-mails saíram"); for (const m of enviados) for (const t of [m.assunto, m.texto.replace(/https?:\/\/\S+/g, "")]) conferir(t, `e-mail: ${t}`, m.para !== empresa.email && [a, b].some((x) => x.conta.email === m.para));
});
// O texto novo de um aviso ao autônomo nasce em qualquer feature: a leitura do código pega o que nenhum cenário provocou.
test("nenhum aviso escrito para o autônomo fala da taxa da empresa", () => {
  const raiz = new URL("../../src/features/", import.meta.url); let lidos = 0;
  for (const f of readdirSync(raiz, { recursive: true }).filter((x) => x.endsWith(".js"))) for (const [linha] of readFileSync(new URL(f, raiz), "utf8").matchAll(/avisar\(\{\s*conta:[^\n]*/g)) { lidos++; assert(!falaDaTaxa(linha), `${f}: ${linha.slice(0, 160)}`); }
  assert(lidos >= 10, `só ${lidos} avisos lidos`);
});
