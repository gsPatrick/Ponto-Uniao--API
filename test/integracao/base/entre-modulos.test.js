/** O que só aparece quando os módulos se juntam. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { agora } from "../../../src/utils/relogio.js";
import { fusoDoEstado } from "../../../src/utils/fuso.js";
import { descer, limpar, modelos as M, navegador, novaEmpresa, novaMissao, novoAutonomo, SENHA, subir } from "../../apoio/index.js";
import { avisar } from "../../../src/features/avisos/avisar.service.js";
import { reservar } from "../../../src/features/missoes/reserva.service.js";
import { novoConvite } from "../../../src/features/convites/convites-criar.service.js";
import { VERSAO_LEGAL } from "../../../src/config/regras.js";

before(subir); beforeEach(limpar); after(descer);
test("Restaurar mantém os dias da agenda e a meta, e tira as opções", async () => {
  const { conta, n } = await novoAutonomo();
  await conta.update({ preferencias: { meta: 500, bloqueados: ["2027-01-10"], vida: { salvas: ["f1"] }, silencio: true } });
  await n.post("/v1/conta/preferencias/restaurar");
  assert.deepEqual((await conta.reload()).preferencias, { meta: 500, bloqueados: ["2027-01-10"], vida: { salvas: ["f1"] } });
});
test("gestor removido volta com o mesmo e-mail; gestor ativo não troca de empresa", async () => {
  const { empresa } = await novaEmpresa(), outra = await novaEmpresa();
  const antiga = await M.Conta.create({ tipo: "gestor", email: "volta@exemplo.com", senhaHash: "x", emailConfirmadoEm: agora() });
  const g = await M.Gestor.create({ empresaId: empresa.id, contaId: antiga.id, nome: "Rui", email: antiga.email, papel: "gerente", aceitoEm: agora() });
  const convidar = async () => { const { token, campos } = novoConvite(); await M.Gestor.create({ empresaId: outra.empresa.id, nome: "Rui", email: antiga.email, papel: "gerente", ...campos }); return token; };
  const token = await convidar(), aceitar = () => navegador().post(`/v1/convites/${token}/aceitar`, { nome: "Rui Tavares", senha: SENHA, aceite: VERSAO_LEGAL });
  assert.equal((await aceitar()).corpo.error, "email-ocupado");
  await g.update({ removidoEm: agora() });
  const r = await aceitar();
  assert.ok(r.status < 300, JSON.stringify(r.corpo));
  assert.ok((await antiga.reload()).excluidaEm);
  assert.equal((await g.reload()).contaId, antiga.id, "o histórico continua com a conta antiga");
});
test("a mesma chave avisa os dois lados, e cada um só uma vez", async () => {
  const { conta } = await novoAutonomo(), { empresa } = await novaEmpresa();
  const aviso = { tipo: "horas", titulo: "Horas", chave: "horas:1" };
  for (let i = 0; i < 2; i++) { await avisar({ ...aviso, conta: conta.id }); await avisar({ ...aviso, empresa: empresa.id }); }
  assert.equal(await M.Evento.count(), 2);
});
test("a unidade nasce no fuso do estado", () => assert.deepEqual(["SP", "AM", "AC"].map(fusoDoEstado), ["America/Sao_Paulo", "America/Manaus", "America/Rio_Branco"]));
test("reserva que esperava a exclusão da conta não passa", async () => {
  const { conta, autonomo } = await novoAutonomo(), { empresa, unidades: [unidade] } = await novaEmpresa();
  const m = await novaMissao({ empresa, unidade });
  await M.Conta.update({ excluidaEm: agora() }, { where: { id: conta.id } });
  await assert.rejects(reservar({ conta, autonomo }, m.id), (e) => e.statusCode === 401);
  assert.equal(await M.Participacao.count(), 0);
});
test("excluir a conta apaga as chaves do rosto", async () => {
  const { conta } = await novoAutonomo();
  await M.ChaveAcesso.create({ contaId: conta.id, credencial: "abc", chavePublica: Buffer.from("x"), nome: "iPhone" });
  const { apagarDados } = await import("../../../src/features/conta-encerrar/apagar-dados.service.js");
  await M.sequelize.transaction((t) => apagarDados(conta, null, t));
  assert.equal(await M.ChaveAcesso.count(), 0);
});
