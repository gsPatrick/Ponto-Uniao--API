import { Op } from "sequelize";
import { Cobranca, Gestor, Missao, Unidade } from "../../models/index.js";
import { AppError, conflito, invalido, naoExiste, naoPermitido } from "../../utils/app-error.js";
import { digitos } from "../../utils/documentos.js";
import { fusoDoEstado } from "../../utils/fuso.js";
import { agora } from "../../utils/relogio.js";
import { enderecoDoCep } from "../consultas/consultas.service.js";
import { posicionar } from "../consultas/posicao.service.js";
import { partesDoSaldo } from "../saldo/saldo-lancar.service.js";
import { verUnidade } from "./empresa-base.service.js";
import { comEmpresa } from "./empresa-dados.service.js";

const vivas = (empresaId) => ({ empresaId, removidaEm: null });
/** CEP que não existe é erro da pessoa; consulta fora do ar não impede ninguém de salvar. */
async function fusoDoCep(cep) {
  if (!cep) return {};
  try { return { fuso: fusoDoEstado((await enderecoDoCep(cep)).uf) }; } catch (e) {
    if (e instanceof AppError && e.statusCode === 404) throw invalido("dado-invalido", e.message, { campo: "cep" });
    return {};
  }
}
async function nomeLivre(empresaId, nome, menos, transaction) {
  const outras = await Unidade.findAll({ where: vivas(empresaId), attributes: ["id", "nome"], transaction });
  if (outras.some((u) => u.id !== menos && u.nome.toLowerCase() === nome.toLowerCase())) throw conflito("nome-repetido", "Já existe uma unidade com este nome.", { campo: "nome" });
}
export async function achar(empresaId, id, transaction) {
  const u = await Unidade.findOne({ where: { id, ...vivas(empresaId) }, lock: true, transaction });
  if (!u) throw naoExiste("Não encontramos esta unidade.");
  return u;
}
export async function criarUnidade(req, dados) {
  const fuso = await fusoDoCep(dados.cep);
  const nova = await comEmpresa(req, "unidade.criar", async (empresa, transaction) => {
    await nomeLivre(empresa.id, dados.nome, null, transaction);
    const u = await Unidade.create({ empresaId: empresa.id, ...dados, ...fuso }, { transaction });
    return { resposta: verUnidade(u), alvo: u.id };
  });
  await posicionar(dados.cep);
  return nova;
}
export async function editarUnidade(req, id, dados) {
  // Antes de travar: consulta de fora não pode segurar a fila. CEP que não mudou não é conferido de novo.
  const antes = dados.cep && await Unidade.findOne({ where: { id, ...vivas(req.empresa.id) }, attributes: ["cep"] });
  const fuso = antes && digitos(antes.cep) !== dados.cep ? await fusoDoCep(dados.cep) : {};
  const nova = await comEmpresa(req, "unidade.editar", async (empresa, transaction) => {
    const u = await achar(empresa.id, id, transaction);
    if (dados.nome) await nomeLivre(empresa.id, dados.nome, id, transaction);
    // A posição é a do CEP: enquanto ele não muda, ela vale. Sem CEP, endereço novo fica sem posição.
    const cep = digitos(dados.cep ?? u.cep);
    const mudouLugar = cep !== digitos(u.cep) || (!cep && dados.endereco !== undefined && dados.endereco !== u.endereco);
    await u.update({ ...dados, ...fuso, ...(mudouLugar && { latitude: null, longitude: null }) }, { transaction });
    return { resposta: verUnidade(u), alvo: id, detalhe: { campos: Object.keys(dados) } };
  });
  await posicionar(dados.cep);
  return nova;
}
const reaisDe = (centavos) => (centavos / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
export const removerUnidade = (req, id) => comEmpresa(req, "unidade.remover", async (empresa, transaction) => {
  const u = await achar(empresa.id, id, transaction);
  if (await Unidade.count({ where: vivas(empresa.id), transaction }) === 1) throw naoPermitido("ultima-unidade", "A empresa precisa de pelo menos uma unidade.");
  const abertas = await Missao.count({ where: { unidadeId: id, canceladaEm: null, fimEm: { [Op.gt]: agora() } }, transaction });
  if (abertas) throw naoPermitido("missao-aberta", `Para remover, espere terminar ou cancele ${abertas === 1 ? "a missão aberta" : `${abertas} missões abertas`} aqui.`);
  // As duas partes: uma devendo e outra sobrando somam zero, e ainda há o que acertar.
  const partes = await partesDoSaldo(id, transaction), saldo = partes.manual + partes.automatico || partes.automatico;
  if (saldo) throw naoPermitido("com-saldo", `Esta unidade ainda tem ${reaisDe(saldo)} de saldo. Use o saldo ou fale com o suporte antes de remover.`);
  // Um Pix de recarga pago depois cairia em uma unidade que não existe mais.
  if (await Cobranca.count({ where: { unidadeId: id, situacao: "aberta", [Op.or]: [{ venceEm: { [Op.gt]: agora() } }, { informadaEm: { [Op.ne]: null } }] }, transaction })) throw naoPermitido("recarga-aberta", "Há uma recarga em aberto nesta unidade. Cancele a recarga ou espere a nossa conferência.");
  // Sem unidade, o gestor veria todas. Quem cuida só desta muda de unidade ou sai antes; convite pendente também conta.
  const cuidam = await Gestor.findAll({ where: { empresaId: empresa.id, unidadeId: id, removidoEm: null }, order: [["criadoEm", "ASC"]], transaction });
  if (cuidam.length) throw naoPermitido("com-gestor", `${cuidam.length === 1 ? `${cuidam[0].nome} cuida` : `${cuidam.length} gestores cuidam`} só desta unidade. Em Gestores, escolha outra unidade ou tire o acesso antes de remover.`);
  await u.update({ removidaEm: agora() }, { transaction });
  return { alvo: id, detalhe: { nome: u.nome } };
});
