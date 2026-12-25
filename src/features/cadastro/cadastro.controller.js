import { resumoDaConta } from "../acesso/acesso.service.js";
import { concluirCadastro } from "./cadastro-concluir.service.js";
import * as cadastro from "./cadastro.service.js";

export const ver = async (req, res) => res.json(await cadastro.verCadastro(req.conta));
export const salvar = async (req, res) => res.json(await cadastro.salvarEtapa(req.conta, req.valido.body));
export const pedirEnvio = async (req, res) => res.status(201).json(await cadastro.pedirEnvio(req.conta, req.valido.body.papel));
export const enviar = async (req, res) => res.json(await cadastro.enviarCadastro(req.conta));
export const revisar = (sim) => async (req, res) => res.json(await cadastro.pedirRevisao(req.conta, sim));
export const entrar = async (req, res) => { await concluirCadastro(req.conta); res.json(await resumoDaConta(req.conta)); };
