import { momentoCompleto } from "../../utils/tempo.js";
import { resumo } from "../../utils/cripto.js";
import { agora } from "../../utils/relogio.js";
import { baseAutonomo } from "./base-autonomo.service.js";
import { baseEmpresa } from "./base-empresa.service.js";

const marcaDe = (v, letras) => resumo(JSON.stringify(v ?? null)).slice(0, letras);
/**
 * Três respostas, da mais leve para a mais pesada:
 * 304 se nada mudou; só as partes que mudaram, com `?tem=missions:1a2b,paid:3c4d` (o `partes` da última resposta); tudo, sem `tem`.
 * A versão ignora `agora`. A hora vai também no cabeçalho Date.
 */
const enviar = (montar) => async (req, res) => {
  const dados = await montar(req);
  const versao = marcaDe(dados, 27);
  res.set("ETag", `W/"${versao}"`);
  // O Express responderia 200: o fetch acrescenta "no-cache" quando é o próprio código que envia If-None-Match.
  if (req.get("if-none-match")?.includes(`"${versao}"`)) return res.status(304).end();
  const partes = Object.fromEntries(Object.entries(dados).map(([nome, v]) => [nome, marcaDe(v, 12)]));
  const { tem } = req.valido.query;
  const vao = tem ? Object.fromEntries(Object.entries(dados).filter(([nome]) => tem.get(nome) !== partes[nome])) : dados;
  res.json({ ...vao, ...(tem && { parcial: true }), partes, agora: momentoCompleto(agora()), versao });
};
export const autonomo = enviar(baseAutonomo);
export const empresa = enviar(baseEmpresa);
