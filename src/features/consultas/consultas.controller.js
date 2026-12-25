import { empresaNaReceita } from "../acesso/consulta.service.js";
import { enderecoDoCep } from "./consultas.service.js";

export const cep = async (req, res) => res.json(await enderecoDoCep(req.valido.params.cep));
export const cnpj = async (req, res) => res.json(await empresaNaReceita(req.valido.params.cnpj, { aceitaInativa: true }));
