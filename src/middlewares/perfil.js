/** Carrega quem está agindo. Usar depois de `autenticar("autonomo")` ou `autenticar("gestor")`. */
import { Autonomo, Empresa, Gestor } from "../models/index.js";
import { naoExiste, proibido } from "../utils/app-error.js";
import { catchAsync } from "../utils/catch-async.js";

/** Iguais a POWERS, em lib/company.js do front. */
export const PODERES = {
  dono: ["publicar", "missoes", "horas", "avaliar", "dinheiro", "conta", "pessoas"],
  gerente: ["publicar", "missoes", "horas", "avaliar"],
  financeiro: ["dinheiro"],
};
export const pode = (gestor, permissao) => PODERES[gestor.papel].includes(permissao);
/** O limite do mês é da empresa inteira: só vê quem cuida do dinheiro de todas as unidades. */
export const veOLimite = (gestor) => pode(gestor, "dinheiro") && !gestor.unidadeId;
const PENDENTE = () => proibido("Termine o seu cadastro para entrar.", "cadastro-pendente");

export const autonomo = catchAsync(async (req, res, next) => {
  req.autonomo = await Autonomo.findByPk(req.conta.id);
  if (!req.autonomo) throw PENDENTE();
  next();
});
/** Empresa desativada lê a própria situação e o dinheiro, e paga o que deve; a bloqueada por dívida continua, menos para publicar. */
export const gestor = catchAsync(async (req, res, next) => {
  req.gestor = await Gestor.findOne({ where: { contaId: req.conta.id, removidoEm: null }, include: { model: Empresa, as: "empresa" } });
  if (!req.gestor) throw PENDENTE();
  req.empresa = req.gestor.empresa;
  next();
});
export const empresaAtiva = (req, res, next) => next(req.empresa.situacao === "desativada" ? proibido("A conta da empresa está desativada.", "conta-desativada") : undefined);
/** Os dados de cobrança valem para todas as unidades: quem cuida de uma só não troca. */
export const daEmpresaToda = (req, res, next) => next(req.gestor.unidadeId ? proibido("Isto vale para a empresa inteira. Peça a quem cuida de todas as unidades.") : undefined);
export const permite = (permissao) => (req, res, next) => next(pode(req.gestor, permissao) ? undefined : proibido());
/** Gestor de uma unidade só enxerga a dela. As outras não existem para ele. */
export const noAlcance = (g, unidadeId) => { if (g.unidadeId && g.unidadeId !== unidadeId) throw naoExiste(); };
export const filtroUnidade = (g, unidadeId) => {
  if (unidadeId) noAlcance(g, unidadeId);
  const id = unidadeId || g.unidadeId;
  return { empresaId: g.empresaId, ...(id && { unidadeId: id }) };
};
