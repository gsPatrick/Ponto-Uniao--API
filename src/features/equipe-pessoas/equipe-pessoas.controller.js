import { decidirAlerta as decidir } from "../alertas/alertas-decidir.service.js";
import { trocarChaveDaPessoa } from "./chave-da-pessoa.service.js";
import { efeitoDaSuspeita, listarAlertas as listar } from "./suspeita.service.js";
import { listarVinculos as vinculos, mudarVinculo as mudar } from "./vinculos.service.js";

const acao = (fn) => async (req, res) => res.json(await fn(req.conta, req.valido.params.id, req.valido.body, req.ip));
export const listarAlertas = async (req, res) => res.json(await listar(req.valido.query));
export const verEfeito = async (req, res) => res.json(await efeitoDaSuspeita(req.valido.params.id));
export const listarVinculos = async (req, res) => res.json(await vinculos(req.valido.query));
export const mudarVinculo = acao(mudar);
export const decidirAlerta = acao(decidir);
export const trocarChave = acao(trocarChaveDaPessoa);
