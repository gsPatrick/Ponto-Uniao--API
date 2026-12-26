import { Op } from "sequelize";
import { pode } from "../../middlewares/perfil.js";
import { Arquivo, Conta, Gestor, Missao, Participacao } from "../../models/index.js";
import { ler } from "../../providers/armazenamento/index.js";
import { naoExiste } from "../../utils/app-error.js";
import { resumo } from "../../utils/cripto.js";
import { agora } from "../../utils/relogio.js";
import { naMissao } from "../participacao/participacao.service.js";
import { daLogo, PAPEL } from "./fotos.constants.js";

/** Só a loja onde a pessoa tem lugar, e só se ela deixa a foto aparecer. Gestor de uma unidade, só as pessoas dela. */
async function lojaPodeVer(gestor, contaId) {
  const conta = await Conta.findOne({ where: { id: contaId, excluidaEm: null }, attributes: ["preferencias"] });
  if (!conta || conta.preferencias.fotoLojas === false) return false;
  const missao = { model: Missao, as: "missao", required: true, attributes: [], where: { empresaId: gestor.empresaId, ...(gestor.unidadeId && { unidadeId: gestor.unidadeId }) } };
  return !!(await Participacao.findOne({ where: { contaId, ...naMissao }, include: missao, attributes: ["id"] }));
}
/** Ninguém descobre se a foto existe: sem permissão, a resposta é a mesma de quando não há foto. */
export async function abrirFoto({ conta, gestor }, id, tamanho) {
  const inteira = tamanho === "inteira";
  const a = await Arquivo.findOne({ where: { id, situacao: "pronto" } });
  const [, empresaId, papel] = a?.papel.match(/^(?:logo:([^:]+):)?(foto|fotoBase)$/) || [];
  if (papel !== (inteira ? PAPEL.base : PAPEL[512])) throw naoExiste();
  const ok = empresaId
    ? (gestor ? empresaId === gestor.empresaId && (!inteira || pode(gestor, "conta")) : !inteira)
    : (gestor ? !inteira && await lojaPodeVer(gestor, a.contaId) : a.contaId === conta.id);
  if (!ok) throw naoExiste();
  return inteira ? { mime: a.mime, conteudo: await ler(a.id) } : menor(a, tamanho);
}
/** A equipe vê o recorte de qualquer pessoa ou empresa que ainda tem conta. */
export async function abrirFotoParaEquipe(id, tamanho) {
  const a = await Arquivo.findOne({ where: { id, situacao: "pronto" } });
  if (!/^(logo:[^:]+:)?foto$/.test(a?.papel ?? "") || !(await Conta.count({ where: { id: a.contaId, excluidaEm: null } }))) throw naoExiste();
  return menor(a, tamanho);
}
async function menor(a, tamanho) {
  const pedido = tamanho === "512" ? a : await Arquivo.findOne({ where: { contaId: a.contaId, papel: a.papel.replace(/foto$/, PAPEL[tamanho]), situacao: "pronto" } });
  if (!pedido) throw naoExiste();
  return { mime: pedido.mime, conteudo: await ler(pedido.id) };
}
/** A tela do convite mostra a logo antes de a pessoa ter conta: quem abre é o convite que ainda vale. */
export async function abrirLogoDoConvite(token, tamanho) {
  const g = await Gestor.findOne({ where: { conviteHash: resumo(token), aceitoEm: null, removidoEm: null, conviteVenceEm: { [Op.gt]: agora() } }, attributes: ["empresaId"] });
  const a = g && await Arquivo.findOne({ where: { papel: daLogo(g.empresaId) + PAPEL[512], situacao: "pronto" } });
  if (!a) throw naoExiste();
  return menor(a, tamanho);
}
