import * as cadastros from "./equipe-cadastros.service.js";
import { comPrazo } from "../equipe-painel/prazo-da-fila.service.js";

export const listar = async (req, res) => res.json(await comPrazo(["cadastros", "revisoes"], await cadastros.listarCadastros(req.valido.query)));
export const abrir = async (req, res) => res.json(await cadastros.abrirCadastro(req.conta, req.valido.params.id, req.ip));
export const decidir = async (req, res) => res.json(await cadastros.decidirCadastro(req.conta, req.valido.params.id, req.valido.body, req.ip));
