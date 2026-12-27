/**
 * As credenciais da Efí. Entram, são cifradas e nunca mais saem: a leitura mostra só o final de cada uma.
 * Trocar é gravar outra (rascunho), testar e pôr para valer. A de antes continua lendo avisos por um tempo, e nada para no meio.
 * Pôr para valer não liga o modo automático.
 */
import { QueryTypes } from "sequelize";
import { env } from "../../config/env.js";
import { regra } from "../../config/regras.js";
import { Auditoria, CredencialGateway, sequelize } from "../../models/index.js";
import { abrirCredencial, efiDe, opcoesDeTeste } from "../../providers/pagamentos/efi/aberta.js";
import { criarEfi } from "../../providers/pagamentos/efi/index.js";
import { contar } from "../../middlewares/limite.js";
import { conflito, foraDoAr, naoExiste, naoPermitido } from "../../utils/app-error.js";
import { log } from "../../utils/log.js";
import { cifrarTexto, indice, segredo } from "../../utils/cripto.js";
import { reais } from "../../utils/horas.js";
import { esconderChave } from "../../utils/pix.js";
import { agora, daqui } from "../../utils/relogio.js";
import { exigirSenha } from "../conta/seguranca.service.js";
import { regrasAgora } from "../regras/regras-ler.service.js";
import { verSaida } from "../pagamentos/saida.service.js";
import { avisarDonos } from "../equipe-donos/equipe-donos.service.js";
import { lerCertificado } from "./certificado.service.js";
import { faltaParaAtivar, testeVale, travarGateway } from "./falta-para-ativar.service.js";
import { verPareceres } from "./pareceres.service.js";
import { AMBIENTE, AO_TESTAR } from "./gateway.constants.js";

const NOME = { teste: "teste", producao: "produção" };
const final = (v) => `•••${v.slice(-4)}`, PARTES = ["clientId", "clientSecret", "certificado", "chavePix"], FALTA = "Preencha Client ID, Client Secret, certificado e chave Pix.";
const inteira = (valores) => PARTES.every((k) => valores[k]);
const emHoras = (n) => `${n} ${n === 1 ? "hora" : "horas"}`;
const anotar = (equipe, acao, alvo, detalhe, ip, transaction) => Auditoria.create({ contaId: equipe.id, acao: `gateway.${acao}`, alvo, detalhe, ip, em: agora() }, { transaction });
/** Uma mudança por vez, para não haver duas valendo nem uma ativada enquanto outra pessoa desliga. */
const emFila = (fn) => sequelize.transaction(async (transaction) => { await travarGateway(transaction); return fn(transaction); });
async function achar(id, opcoes, Modelo = CredencialGateway) {
  const c = await Modelo.findByPk(id, opcoes);
  if (!c) throw naoExiste("Não encontramos esta credencial.");
  return c;
}
export { abrirCredencial } from "../../providers/pagamentos/efi/aberta.js";

function tela(c) {
  return {
    id: c.id, provedor: c.provedor, ambiente: c.ambiente, situacao: c.situacao, ...c.finais, reserva: reais(c.reservaCentavos),
    completa: inteira(c.finais),
    certificado: c.certificadoAte && { digital: c.finais.certificado, de: c.certificadoDe, ate: c.certificadoAte, vencido: c.certificadoAte <= agora(), dias: Math.floor((c.certificadoAte - agora()) / 864e5) },
    teste: c.testadaEm && { em: c.testadaEm, ok: c.testeOk, vale: testeVale(c, regra.GATEWAY_TESTE_VALE_H), itens: c.teste ?? [] },
    criadaEm: c.criadoEm, ativadaEm: c.ativadaEm, avisoEm: c.avisoEm, antigaAte: c.antigaAte, desligadaEm: c.desligadaEm, motivo: c.motivo,
  };
}
export async function verGateway() {
  const lista = await CredencialGateway.findAll({ order: [[sequelize.literal("situacao = 'ativa'"), "DESC"], ["criadoEm", "DESC"]], limit: 30 });
  const { valores } = await regrasAgora(), falta = await faltaParaAtivar(valores);
  return { ambiente: AMBIENTE, automatico: valores.MODO_FINANCEIRO === "automatico", falta: falta.map((f) => f.texto), itens: falta, pareceres: await verPareceres(), aoTestar: AO_TESTAR, saida: await verSaida(), credenciais: lista.map(tela) };
}
/** `base`: para trocar só uma parte, como o certificado. O resto vem da credencial apontada, sem passar pela tela. */
export async function gravar(equipe, { senha, base, reserva, parcial = false, ...novos }, ip) {
  await exigirSenha(equipe, senha);
  const de = base && await achar(base), antes = base ? await abrirCredencial(base) : {};
  const campos = Object.keys(novos).filter((k) => novos[k] !== undefined);
  const { ambiente, ...valores } = { ...antes, ...Object.fromEntries(campos.map((k) => [k, novos[k]])) };
  if (novos.certificado && novos.senhaCertificado === undefined) valores.senhaCertificado = ""; // a senha de antes era do outro arquivo
  if (de && ambiente !== de.ambiente) throw naoPermitido("ambiente", "Para trocar de ambiente, grave uma credencial inteira.", { campo: "ambiente" });
  if (parcial ? !PARTES.some((k) => valores[k]) : !inteira(valores)) throw naoPermitido("falta", FALTA);
  const certificado = valores.certificado ? lerCertificado(valores.certificado, valores.senhaCertificado) : null;
  const c = await sequelize.transaction(async (transaction) => {
    const nova = await CredencialGateway.create({
      provedor: "efi", ambiente, valoresCifrados: cifrarTexto(JSON.stringify({ ...valores, segredoDoAviso: segredo() })), contaIndice: indice(`gateway:efi:${ambiente}:${valores.chavePix ?? ""}`),
      finais: { ...(valores.clientId && { clientId: final(valores.clientId) }), ...(valores.clientSecret && { clientSecret: final(valores.clientSecret) }), ...(valores.chavePix && { chavePix: esconderChave(valores.chavePix) }), ...(certificado && { certificado: certificado.digital }), ...(valores.chaveComissao && { chaveComissao: esconderChave(valores.chaveComissao) }) },
      reservaCentavos: reserva === undefined ? de?.reservaCentavos ?? 0 : Math.round(reserva * 100), certificadoDe: certificado?.de ?? null, certificadoAte: certificado?.ate ?? null, criadaPor: equipe.id,
    }, { transaction });
    await anotar(equipe, "gravar", nova.id, { ambiente, campos: campos.filter((k) => k !== "ambiente"), ...(base && { base }) }, ip, transaction);
    return nova;
  });
  await avisarDonos("Uma credencial da Efí foi gravada", `Ambiente de ${NOME[ambiente]}. Ela ainda não está valendo. Quem gravou: ${equipe.email}.`);
  return tela(await c.reload());
}
/** Fala com a Efí, mas não move dinheiro. `opcoes` só existe para os testes apontarem a Efí falsa. */
export async function testar(equipe, id, { ciente = false } = {}, ip = "", opcoes = opcoesDeTeste()) {
  if (!ciente) throw conflito("confirme-o-teste", AO_TESTAR, { campo: "ciente" });
  if (!inteira((await achar(id)).finais)) throw naoPermitido("falta", FALTA);
  await contar(`gateway-teste:${equipe.id}`, 10, 600);
  const efi = criarEfi(await abrirCredencial(id), opcoes);
  let r; try { r = await efi.testarConexao(); } finally { efi.fechar(); }
  return emFila(async (transaction) => {
    const c = await achar(id, { lock: true, transaction });
    if (c.situacao === "desligada") throw conflito("desligada", "Esta credencial foi desligada durante o teste.");
    await c.update({ testadaEm: agora(), testeOk: r.ok, teste: r.itens }, { transaction });
    await anotar(equipe, "testar", id, { ok: r.ok, falhou: r.itens.filter((i) => !i.ok).map((i) => i.item) }, ip, transaction);
    return tela(c);
  });
}
/** O segredo está no endereço: ele só vai para a Efí, nunca para resposta, log ou auditoria. */
async function cadastrarEndereco(id) {
  if (!env.API_PUBLICA) throw naoPermitido("sem-endereco", "O endereço público da API ainda não foi configurado no servidor.");
  const { segredoDoAviso } = await abrirCredencial(id);
  await efiDe({ credencialId: id }).cadastrarAviso(`${env.API_PUBLICA}${env.APP_API_PREFIX}/v1/pagamentos/aviso/${id}/${segredoDoAviso}`);
}
export async function cadastrarAvisos(equipe, id, { senha }, ip) {
  await exigirSenha(equipe, senha);
  const c = await achar(id);
  if (c.situacao !== "ativa") throw naoPermitido("nao-vale", "Só a credencial que está valendo recebe avisos novos.");
  try { await cadastrarEndereco(id); } catch (e) { if (e.code) throw e; log.error({ credencial: id, motivo: e.message }, "o endereço dos avisos não foi cadastrado"); throw foraDoAr("A Efí não aceitou o endereço dos avisos. Tente de novo em instantes."); }
  await sequelize.transaction((transaction) => anotar(equipe, "avisos", id, {}, ip, transaction));
  return tela(await c.reload());
}
/** Há dinheiro que só esta conta resolve? */
async function emAberto(transaction) {
  const [l] = await sequelize.query(`SELECT (SELECT count(*) FROM repasses WHERE modo = 'automatico' AND situacao = 'enviando')::int AS pix, (SELECT count(*) FROM cobrancas WHERE modo = 'automatico' AND situacao = 'aberta')::int AS recargas,
    (SELECT coalesce(sum(centavos), 0) FROM movimentos WHERE modo = 'automatico')::bigint AS saldo, (SELECT coalesce(sum(centavos), 0) FROM ganhos WHERE modo = 'automatico' AND repasse_id IS NULL)::bigint AS ganhos`, { type: QueryTypes.SELECT, transaction });
  return { ...l, tem: Boolean(l.pix || l.recargas || l.saldo || l.ganhos) };
}
/** Passa a ser a que vale. A de antes vira `antiga`: não paga nem cobra mais, só lê os avisos que ainda chegarem. */
export async function ativar(equipe, id, { senha, outraConta = false }, ip) {
  await exigirSenha(equipe, senha);
  const [c, mudou] = await emFila(async (transaction) => {
    const nova = await achar(id, { lock: true, transaction });
    if (nova.situacao === "ativa") return [nova, false];
    if (nova.situacao === "desligada") throw conflito("desligada", "Esta credencial foi desligada. Grave outra.");
    if (nova.ambiente !== AMBIENTE) throw naoPermitido("ambiente", `Aqui só vale credencial de ${NOME[AMBIENTE]}.`);
    if (!inteira(nova.finais)) throw naoPermitido("falta", FALTA);
    if (nova.certificadoAte <= agora()) throw naoPermitido("certificado-vencido", "O certificado desta credencial venceu.");
    const { valores: { GATEWAY_TESTE_VALE_H: vale, GATEWAY_ANTIGA_DIAS: dias } } = await regrasAgora(transaction);
    if (!testeVale(nova, vale)) throw naoPermitido("sem-teste", `Teste a conexão antes. O teste vale por ${emHoras(vale)}.`);
    const atual = await CredencialGateway.findOne({ where: { provedor: nova.provedor, situacao: "ativa" }, lock: true, transaction });
    if (atual && atual.contaIndice !== nova.contaIndice && !outraConta) throw conflito("outra-conta", "A chave Pix é outra, então o dinheiro vai entrar e sair por outra conta. Confirme para continuar.", { campo: "outraConta" });
    await atual?.update({ situacao: "antiga", antigaAte: daqui({ dias }) }, { transaction });
    await nova.update({ situacao: "ativa", ativadaEm: agora(), antigaAte: null }, { transaction });
    await anotar(equipe, "ativar", id, { ambiente: nova.ambiente, ...(atual && { antes: atual.id, outraConta: atual.contaIndice !== nova.contaIndice }) }, ip, transaction);
    return [nova, true];
  });
  // Não deu: o dono pode repetir, e a falta aparece na lista.
  if (mudou) await cadastrarEndereco(id).catch((e) => log.error({ credencial: id, motivo: e.message }, "o endereço dos avisos não foi cadastrado"));
  if (mudou) await avisarDonos("A credencial da Efí mudou", `Outra credencial passou a valer. Quem mudou: ${equipe.email}.`);
  return tela(c);
}
/** Apaga os valores do banco, para sempre. É a saída para vazamento, então vale na hora e em qualquer situação. */
export async function desligar(equipe, id, { senha, motivo, mesmoAssim = false }, ip) {
  await exigirSenha(equipe, senha);
  const [c, mudou] = await emFila(async (transaction) => {
    const alvo = await achar(id, { lock: true, transaction });
    if (alvo.situacao === "desligada") return [alvo, false];
    const antes = alvo.situacao;
    if (antes === "ativa" && !mesmoAssim) {
      const { tem, pix, recargas, saldo, ganhos } = await emAberto(transaction), ligado = (await regrasAgora(transaction)).valores.MODO_FINANCEIRO === "automatico";
      if (tem || ligado) throw conflito("em-uso", `${ligado ? "O modo automático está ligado. " : ""}${tem ? "Ainda há dinheiro que passa por esta conta. " : ""}Sem credencial, recargas e Pix param até você pôr outra. Confirme para desligar mesmo assim.`, { campo: "mesmoAssim", pix, recargas, saldo: reais(saldo), ganhos: reais(ganhos) });
    }
    await alvo.update({ situacao: "desligada", valoresCifrados: null, desligadaEm: agora(), motivo }, { transaction });
    await anotar(equipe, "desligar", id, { antes, motivo }, ip, transaction);
    return [alvo, true];
  });
  if (mudou) await avisarDonos("Uma credencial da Efí foi desligada", `Motivo: ${motivo}. Quem desligou: ${equipe.email}. Se ela vazou, revogue também no painel da Efí.`);
  return tela(c);
}
/** O dinheiro do Ponto União que fica na conta para tarifas e estornos. Não é segredo, então muda sem gravar outra credencial. */
export async function mudarReserva(equipe, id, { senha, reserva }, ip) {
  await exigirSenha(equipe, senha);
  return emFila(async (transaction) => {
    const c = await achar(id, { lock: true, transaction }), antes = c.reservaCentavos, centavos = Math.round(reserva * 100);
    if (c.situacao === "desligada") throw conflito("desligada", "Esta credencial foi desligada. Grave outra.");
    if (Number(antes) !== centavos) { await c.update({ reservaCentavos: centavos }, { transaction }); await anotar(equipe, "reserva", id, { de: reais(antes), para: reserva }, ip, transaction); }
    return tela(c);
  });
}
