import { buscar, memoria } from "../../utils/http.js";

const BASE = "https://brasilapi.com.br/api";
const guardados = memoria({ prazoMs: 864e5 });
const MINUSCULAS = new Set(["da", "de", "do", "das", "dos", "e", "em"]);
const MAIUSCULAS = new Set(["sa", "s/a", "me", "epp", "ii", "iii"]);
const bonito = (s) => (s || "").trim().toLowerCase().split(/\s+/).map((p, i) => (MAIUSCULAS.has(p.replace(/[,.;]$/, "")) ? p.toUpperCase() : i && MINUSCULAS.has(p) ? p : p.charAt(0).toUpperCase() + p.slice(1))).join(" ");

/** Dados públicos da Receita; null se o CNPJ não existe; erro se está fora do ar. Sócios e telefones não passam daqui. */
export async function consultarCnpj(cnpj) {
  const antes = guardados.ler(cnpj);
  if (antes !== undefined) return antes;
  const res = await buscar(`${BASE}/cnpj/v1/${cnpj}`, { espera: 8000 });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`BrasilAPI ${res.status}`);
  const d = await res.json();
  return guardados.guardar(cnpj, {
    razao: bonito(d.razao_social), fantasia: bonito(d.nome_fantasia),
    situacao: (d.descricao_situacao_cadastral || "").toLowerCase(), ativa: d.descricao_situacao_cadastral === "ATIVA",
    atividade: d.cnae_fiscal_descricao || "", matriz: d.identificador_matriz_filial === 1,
    endereco: {
      rua: bonito([d.descricao_tipo_de_logradouro, d.logradouro].filter(Boolean).join(" ")), numero: d.numero || "", complemento: bonito(d.complemento),
      bairro: bonito(d.bairro), cidade: bonito(d.municipio), uf: d.uf || "", cep: d.cep || "",
    },
  });
}
export async function consultarCepBrasil(cep) {
  const res = await buscar(`${BASE}/cep/v1/${cep}`, { espera: 4000 });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`BrasilAPI ${res.status}`);
  const d = await res.json();
  return { rua: d.street || "", bairro: d.neighborhood || "", cidade: d.city || "", uf: d.state || "" };
}
