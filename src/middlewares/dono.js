import { catchAsync } from "../utils/catch-async.js";
import { proibido } from "../utils/app-error.js";
import { autenticar, contaAtiva } from "./autenticar.js";

/** Rota que só o dono da equipe usa, até para ler. A conta é lida do banco a cada pedido: quem deixou de ser dono perde na hora. */
const ehDono = catchAsync(async (req, res, next) => { if (!req.conta.donoEquipe) throw proibido("Só o dono pode ver e mudar isto.", "so-o-dono"); next(); });
export const soDono = [autenticar("equipe"), contaAtiva, ehDono];
