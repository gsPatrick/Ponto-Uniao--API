import { decidirAlerta as decidir } from "../alertas/alertas-decidir.service.js";
import { verRegistros as registros } from "../registros-acesso/registros-acesso.service.js";
import { trocarChaveDaPessoa } from "./chave-da-pessoa.service.js";
import { efeitoDaSuspeita, listarAlertas as listar } from "./suspeita.service.js";
import { listarVinculos as vinculos, mudarVinculo as mudar } from "./vinculos.service.js";
import { comPrazo } from "../equipe-painel/prazo-da-fila.service.js";

const acao = (fn) => async (req, res) => res.json(await fn(req.conta, req.valido.params.id, req.valido.body, req.ip));
export const listarAlertas = async (req, res) => res.json(await comPrazo(["alertas"], await listar(req.valido.query)));
export const verEfeito = async (req, res) => res.json(await efeitoDaSuspeita(req.valido.params.id));
export const listarVinculos = async (req, res) => res.json(await comPrazo(["vinculos"], await vinculos(req.valido.query)));
export const mudarVinculo = acao(mudar);
export const verRegistros = async (req, res) => res.json(await registros(req.conta, req.valido.body, req.ip));
export const decidirAlerta = acao(decidir);
export const trocarChave = acao(trocarChaveDaPessoa);
