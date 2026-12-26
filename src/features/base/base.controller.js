import { momentoCompleto } from "../../utils/tempo.js";
import { resumo } from "../../utils/cripto.js";
import { agora } from "../../utils/relogio.js";
import { configVersao, regrasVersao } from "../conteudo/conteudo-atual.service.js";
import { baseAutonomo } from "./base-autonomo.service.js";
import { baseEmpresa } from "./base-empresa.service.js";

const marcaDe = (texto, letras) => resumo(texto).slice(0, letras);
const objeto = (textos) => `{${[...textos].map(([nome, t]) => `${JSON.stringify(nome)}:${t}`).join(",")}}`;
/**
 * Três respostas, da mais leve para a mais pesada:
 * 304 se nada mudou; só as partes que mudaram, com `?tem=missions:1a2b,paid:3c4d` (o `partes` da última resposta); tudo, sem `tem`.
 * A versão ignora `agora`. A hora vai também no cabeçalho Date.
 * Cada parte vira texto uma vez só, e esse texto serve à marca, à versão e à resposta: com 200 missões, repetir custava mais que montar.
 */
const enviar = (montar) => async (req, res) => {
  // configVersao mudou? A tela lê GET /v1/config de novo. regrasVersao mudou? Lê GET /v1/regras.
  const textos = new Map(Object.entries({ ...(await montar(req)), configVersao: configVersao(), regrasVersao: regrasVersao() }).filter(([, v]) => v !== undefined).map(([nome, v]) => [nome, JSON.stringify(v)]));
  const versao = marcaDe(objeto(textos), 27);
  res.set("ETag", `W/"${versao}"`);
  // O Express responderia 200: o fetch acrescenta "no-cache" quando é o próprio código que envia If-None-Match.
  if (req.get("if-none-match")?.includes(`"${versao}"`)) return res.status(304).end();
  const partes = Object.fromEntries([...textos].map(([nome, t]) => [nome, marcaDe(t, 12)]));
  const { tem } = req.valido.query;
  const vao = tem ? [...textos].filter(([nome]) => tem.get(nome) !== partes[nome]) : textos;
  const resto = { ...(tem && { parcial: true }), partes, agora: momentoCompleto(agora()), versao };
  res.type("json").send(objeto([...vao, ...Object.entries(resto).map(([nome, v]) => [nome, JSON.stringify(v)])]));
};
export const autonomo = enviar(baseAutonomo);
export const empresa = enviar(baseEmpresa);
