import * as preferencias from "./preferencias.service.js";
import * as seguranca from "./seguranca.service.js";
import { tirarSessao } from "../../utils/cookies.js";

export const verPreferencias = (req, res) => res.json(preferencias.verPreferencias(req.conta, req.sessao));
export const salvarPreferencias = async (req, res) => res.json(await preferencias.salvarPreferencias(req.conta, req.sessao, req.valido.body));
export const restaurarPreferencias = async (req, res) => res.json(await preferencias.restaurarPreferencias(req.conta, req.sessao));
export const sessoes = async (req, res) => res.json({ itens: await seguranca.listarSessoes(req.conta, req.sessao) });
export const desligarSessao = async (req, res) => { 
  await seguranca.desligarSessao(req.conta, req.valido.params.id);
  if (req.valido.params.id === req.sessao.id) tirarSessao(res, req.conta.tipo);
  res.status(204).end();
};
export const desligarOutras = async (req, res) => res.json({ encerradas: await seguranca.desligarOutras(req.conta, req.sessao) });
export const duasEtapas = (ligar) => async (req, res) => { await seguranca.mudarDuasEtapas(req.conta, req.valido.body.senha, ligar, req.ip); res.json({ duasEtapas: ligar }); };
export const pedirContato = async (req, res) => res.json(await seguranca.pedirContato(req.conta, req.valido.body));
export const confirmarContato = async (req, res) => res.json(await seguranca.confirmarContato(req.conta, req.valido.body.code, req.ip));
