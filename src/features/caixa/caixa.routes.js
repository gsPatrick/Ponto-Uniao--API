import { Router } from "express";
import { z } from "zod";
import { limite } from "../../middlewares/limite.js";
import { validar } from "../../middlewares/validar.js";
import { naCaixa } from "../../providers/email/index.js";
import { catchAsync } from "../../utils/catch-async.js";
import { APARELHO, CAIXA, porCaixa, tirarCaixa } from "../../utils/cookies.js";
import { entrar as campos } from "../acesso/acesso.schema.js";
import * as s from "./caixa.service.js";

const ligada = (req, res, next) => { s.exigirLigada(); next(); };
const aberta = (req) => s.exigirAberta(req.cookies[CAIXA]);

export default Router()
  // Sempre responde: é por aqui que as telas de código sabem se mostram o atalho.
  .get("/", catchAsync(async (req, res) => {
    if (!naCaixa()) return res.json({ ligada: false });
    const quem = await s.quemAbriu(req.cookies[CAIXA]);
    res.json(quem ? { ligada: true, email: quem.email, mensagens: await s.listar(quem) } : { ligada: true, email: "" });
  }))
  .post("/entrar", ligada, limite("caixa", 30, 900), validar({ body: campos.body.omit({ tipo: true }) }), catchAsync(async (req, res) => {
    const passe = await s.entrar(req.valido.body, { ip: req.ip, aparelho: req.cookies[APARELHO] });
    porCaixa(res, passe, s.DURA_MS);
    const quem = await s.quemAbriu(passe);
    res.json({ email: quem.email, mensagens: await s.listar(quem) });
  }))
  .post("/sair", ligada, (req, res) => { tirarCaixa(res); res.status(204).end(); })
  .get("/:id", ligada, validar({ params: z.object({ id: z.uuid() }) }), catchAsync(async (req, res) => res.json(await s.ler(await aberta(req), req.valido.params.id))));
