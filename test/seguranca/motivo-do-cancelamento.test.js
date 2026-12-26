/** Por que a empresa cancelou a missão: a lista muda no painel, o texto fica como no dia, e só a equipe lê. A tela da empresa promete isso. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { distribuir } from "../../src/features/avisos/avisos-distribuir.service.js";
import { enviados } from "../../src/providers/email/index.js";
import { descer, limpar, modelos as M, navegador, novaEmpresa, novaEquipe, novaMissao, novoAutonomo, subir, trocarConteudo } from "../apoio/index.js";
import { endereco, todasAsRotas } from "../apoio/rotas.js";

before(subir); after(descer); beforeEach(limpar);
const ok = (r, s = 200) => { assert.equal(r.status, s, JSON.stringify(r.corpo).slice(0, 400)); return r.corpo; };
const lista = async () => ok(await navegador().get("/v1/config")).motivos.cancelamento.map(([, nome]) => nome);
const cancelar = (l, m, corpo) => l.n.delete(`/v1/empresa/missoes/${m.id}`, corpo);

test("a lista muda no painel: troca, ordem e desligado aparecem para a empresa, e a missão cancelada guarda o texto do dia", async () => {
  const { n } = await novaEquipe(), l = await novaEmpresa(), nova = () => novaMissao({ empresa: l.empresa, unidade: l.unidades[0] }), motivo = async (m) => ok(await n.get(`/v1/equipe/missoes/${m.id}`)).cancelamento.motivo;
  assert.deepEqual(await lista(), ["Não preciso mais", "Publiquei errado", "Mudou o dia ou o horário", "A loja não vai abrir", "Outro"]);
  const [a, b, c, d, e, f] = [await nova(), await nova(), await nova(), await nova(), await nova(), await nova()];
  ok(await cancelar(l, a, { motivo: "engano" })); ok(await cancelar(l, b, { motivo: "Publiquei errado" }));
  ok(await trocarConteudo(n, "motivos", (v) => { const [x, y, ...resto] = v.cancelamento; return { ...v, cancelamento: [{ ...y, nome: "Foi engano" }, { ...x, ligado: false }, ...resto] }; }));
  assert.deepEqual(await lista(), ["Foi engano", "Mudou o dia ou o horário", "A loja não vai abrir", "Outro"]);
  ok(await cancelar(l, c, { motivo: "engano" })); ok(await cancelar(l, d, { motivo: "Vamos juntar com outra missão" })); ok(await cancelar(l, e)); ok(await cancelar(l, f, { motivo: "Não preciso mais" }));
  assert.deepEqual([await motivo(a), await motivo(b), await motivo(c), await motivo(d), await motivo(e), await motivo(f)], ["Publiquei errado", "Publiquei errado", "Foi engano", "Vamos juntar com outra missão", "", "Não preciso mais"]);
  assert.equal((await cancelar(l, await nova(), { motivo: "x".repeat(201) })).status, 400);
  assert.equal((await trocarConteudo(n, "motivos", (v) => ({ ...v, cancelamento: v.cancelamento.map((i) => (i.id === "outro" ? { ...i, ligado: false } : i)) }))).status, 400, "sem Outro, quem tem um caso diferente ficaria sem saída");
});
test("o motivo não chega a quem trabalha: nenhuma resposta, planilha, cópia dos dados, aviso ou e-mail", async () => {
  const SEGREDO = "Motivo que só a equipe lê", l = await novaEmpresa(), onde = { empresa: l.empresa, unidade: l.unidades[0] }, a = await novoAutonomo(), outra = await novoAutonomo(), eq = await novaEquipe();
  const m = await novaMissao({ ...onde, vagas: 3, pessoas: [[a.conta, "reservada"]] });
  enviados.length = 0; ok(await cancelar(l, m, { motivo: SEGREDO })); while (await distribuir());
  assert.ok(JSON.stringify(ok(await eq.n.get(`/v1/equipe/missoes/${m.id}`))).includes(SEGREDO), "a equipe lê");
  const p = await M.Participacao.findOne({ where: { missaoId: m.id } }), ids = { id: m.id, missao: m.id, participacao: p.id }, rotas = todasAsRotas().filter((r) => r.metodo === "get" && r.modelo !== "/v1/eventos"); let citou = 0, lidas = 0;
  for (const pessoa of [a, outra]) for (const { modelo } of rotas.filter((r) => !/^\/v1\/(equipe|empresa)/.test(r.modelo))) {
    const r = await pessoa.n.get(endereco(modelo, ids)), texto = JSON.stringify(r.corpo ?? ""); assert.ok(!texto.includes(SEGREDO), modelo);
    if (r.status === 200) lidas++; if (texto.includes(m.id)) citou++;
  }
  assert.ok(lidas > 40 && citou, `o teste precisa ler as telas de verdade: ${lidas} lidas, ${citou} com a missão`);
  assert.ok(await M.Evento.count({ where: { contaId: a.conta.id } }), "a pessoa foi avisada");
  assert.ok(!JSON.stringify([await M.Evento.findAll(), await M.Entrega.findAll(), enviados]).includes(SEGREDO));
  // Nem a própria empresa recebe de volta, a não ser na cópia dos dados dela.
  for (const { modelo } of rotas.filter((r) => r.modelo.startsWith("/v1/empresa"))) assert.ok(!JSON.stringify((await l.n.get(endereco(modelo, ids))).corpo ?? "").includes(SEGREDO), modelo);
});
