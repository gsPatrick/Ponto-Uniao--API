import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, beforeEach, test } from "node:test";
import { TIPOS } from "../../../src/features/avisos/avisos.constants.js";
import { porEmail } from "../../../src/features/avisos/avisos-email.service.js";
import * as M from "../../../src/models/index.js";
import { enviados, simular } from "../../../src/providers/email/index.js";
import { descer, limpar, novaEmpresa, subir } from "../../apoio/index.js";

const evento = (campos) => ({ id: randomUUID(), conteudoVersao: 1, evento: { tipo: "evento", titulo: "Título", texto: "Texto. Toque para ver e pagar.", missaoId: null, chave: null, ...campos } });
/** Monta com o banco e depois manda, como avisos-entregar faz. */
const enviar = async (x) => (await porEmail(x)).enviar();
before(subir); after(descer); beforeEach(limpar);

test("todo tipo de aviso vira e-mail, com desenho, botão e sem mandar tocar", async () => {
  for (const [area, tipo] of [["autonomo", "autonomo"], ["empresa", "gestor"]]) for (const t of Object.keys(TIPOS[area])) {
    enviados.length = 0; await enviar({ conta: { tipo, email: "a@b.c" }, avisos: [evento({ tipo: t, missaoId: randomUUID() })] });
    const [e] = enviados; assert.match(e.html, new RegExp(`/email/[a-z]+-${area === "empresa" ? "laranja" : "azul"}\\.gif`)); assert(!/Toque/.test(e.texto)); assert.match(e.texto, new RegExp(`: http\\S*/${area}`)); assert.match(e.html, /topico=avisos/);
  }
  enviados.length = 0; await enviar({ conta: { tipo: "autonomo", email: "a@b.c" }, juntar: true, avisos: [1, 2, 3, 4].map((n) => evento({ titulo: `Aviso ${n}` })) });
  assert.equal(enviados.length, 1); assert.equal(enviados[0].assunto, "Você tem 4 avisos novos"); assert.match(enviados[0].texto, /Aviso 4/);
});
test("lembrete de fatura leva valor e vencimento; fatura paga não cobra", async () => {
  const loja = await novaEmpresa(); const f = await M.Fatura.create({ empresaId: loja.empresa.id, competencia: "2026-11", vencimento: "2026-12-28", fechadaEm: new Date(), totalCentavos: 842000, taxaCentavos: 0, situacao: "aberta" });
  const mandar = (fase) => enviar({ conta: { tipo: "gestor", email: "a@b.c" }, avisos: [evento({ tipo: "fatura", titulo: "Fatura vencida", chave: `fatura:${f.id}:${fase}` })] });
  await mandar("venceu"); assert.match(enviados[0].texto, /Valor: R\$\s8\.420,00\s+Venceu em: 28 de dezembro/);
  await f.update({ situacao: "paga", pagaEm: new Date(), metodo: "boleto" }); await mandar("perto"); assert(!/8\.420/.test(enviados[1].texto));
  simular.erro = new Error("fora"); const x = evento({}); assert((await enviar({ conta: { tipo: "gestor", email: "a@b.c" }, avisos: [x] })).faltou.has(x.id));
});
