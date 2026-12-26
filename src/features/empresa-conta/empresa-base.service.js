import { pode, veOLimite } from "../../middlewares/perfil.js";
import { Conta, Gestor, Relacao, Unidade } from "../../models/index.js";
import { verCnpj } from "../../utils/documentos.js";
import { reais } from "../../utils/horas.js";
import { modoDe } from "../../utils/modo.js";
import { verTelefone } from "../../utils/telefone.js";
import { textoBloqueio } from "../faturas/bloqueio-texto.service.js";
import { camposDaFoto } from "../fotos/foto-endereco.service.js";

export const verUnidade = (u) => ({ id: u.id, nome: u.nome, cep: u.cep.replace(/^(\d{5})(\d{3})$/, "$1-$2"), endereco: u.endereco, chegada: u.chegada });
/** Quem já entrou aparece com o e-mail com que entra; o convite, com o e-mail convidado. */
export const verGestor = (g) => ({ id: g.id, nome: g.nome, email: g.conta?.email ?? g.email, papel: g.papel, unidade: g.unidadeId ?? "", convite: !g.aceitoEm, ...(!g.aceitoEm && { conviteVenceEm: g.conviteVenceEm }) });
export const verDados = (e) => ({
  nome: e.nome, razao: e.razao, cnpj: verCnpj(e.cnpj), telefone: verTelefone(e.telefone), email: e.email, segmento: e.segmento, sobre: e.sobre,
  desde: e.desde, procuracao: e.procuracao, conta: e.situacao, contaMotivo: e.motivo, contaOrigem: e.situacao === "bloqueada" ? e.bloqueioOrigem ?? "equipe" : "", encerramentoPedidoEm: e.encerramentoPedidoEm,
});
/** Campo que a pessoa não pode ver não vem. A tela trata a falta como "não sei", e nunca como "sem limite". */
export const verCobranca = (e, gestor) => ({
  ...(pode(gestor, "dinheiro") && { emailFatura: e.emailFatura, pagamento: e.pagamento, pedido: e.pedido, separar: e.separar }),
  ...(veOLimite(gestor) && { limite: String(reais(e.limiteCentavos)) }), autoHoras: e.autoHoras, modo: modoDe(e),
});
export const comConta = { model: Conta, as: "conta", attributes: ["id", "email", "situacao", "excluidaEm", "exclusaoPedidaEm"] };

/**
 * O que `settings` e `company` leem sobre a empresa, para quem está usando.
 * Quem cuida de uma unidade recebe só ela, e só os gestores que a alcançam.
 */
export async function empresaBase(gestor) {
  const { empresa, empresaId, unidadeId } = gestor;
  const [todas, gestores, relacoes, foto, bloqueio] = await Promise.all([
    Unidade.findAll({ where: { empresaId, ...(unidadeId && { id: unidadeId }) }, order: [["criadoEm", "ASC"], ["id", "ASC"]] }),
    Gestor.findAll({ where: { empresaId, removidoEm: null }, include: comConta, order: [["criadoEm", "ASC"], ["id", "ASC"]] }),
    Relacao.findAll({ where: { empresaId, tipo: ["favorito", "bloqueado"] }, order: [["criadoEm", "ASC"]] }),
    camposDaFoto({ empresaId }),
    empresa.situacao === "bloqueada" ? textoBloqueio(empresa) : null,
  ]);
  const unidades = todas.filter((u) => !u.removidaEm);
  const ids = (tipo) => relacoes.filter((r) => r.tipo === tipo).map((r) => r.contaId);
  return {
    quem: gestor.id, ...verDados(empresa), ...(bloqueio && { contaBloqueio: bloqueio }), ...foto, ...verCobranca(empresa, gestor),
    // Só para dizer o nome: missão, extrato e fatura antigos ainda apontam para a unidade que saiu.
    unidades: unidades.map(verUnidade), unidadesAntigas: todas.filter((u) => u.removidaEm).map((u) => ({ id: u.id, nome: u.nome })), gestores: gestores.filter((g) => !unidadeId || !g.unidadeId || g.unidadeId === unidadeId).map(verGestor),
    favorites: ids("favorito"), blocked: ids("bloqueado"),
  };
}
