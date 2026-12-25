/** As duas áreas usam estas rotas, e a conta desativada também: é por aqui que ela pede ajuda, leva os dados e se defende. */
import { Op } from "sequelize";
import { autenticar } from "../../middlewares/autenticar.js";
import { autonomo, gestor, pode } from "../../middlewares/perfil.js";
import { Gestor } from "../../models/index.js";
import { proibido } from "../../utils/app-error.js";

const PERFIL = { autonomo, gestor };
export const pessoa = [autenticar(), (req, res, next) => (PERFIL[req.conta.tipo] ? PERFIL[req.conta.tipo](req, res, next) : next(proibido()))];
export const quem = (req) => ({ conta: req.conta, autonomo: req.autonomo, gestor: req.gestor, empresa: req.empresa, area: req.gestor ? "empresa" : "autonomo", ip: req.ip });
/** Quem responde pela conta: a própria pessoa, ou o Responsável da empresa. */
export const responde = ({ gestor: g }) => !g || pode(g, "conta");
export const exigirResponsavel = (q, message) => { if (!responde(q)) throw proibido(message); };

/** Contas da empresa, inclusive de quem já saiu: a conversa é da empresa, não de quem escreveu. */
export async function contasDe({ conta, gestor: g }, papel, transaction) {
  if (!g) return [conta.id];
  return (await Gestor.findAll({ where: { empresaId: g.empresaId, contaId: { [Op.ne]: null }, ...(papel && { papel }) }, attributes: ["contaId"], transaction })).map((x) => x.contaId);
}
