import { buscar } from "../../utils/http.js";

/** Endereço do CEP; null se não existe; erro se está fora do ar. */
export async function consultarCepViaCep(cep) {
  const res = await buscar(`https://viacep.com.br/ws/${cep}/json/`, { espera: 4000 });
  if (!res.ok) throw new Error(`ViaCEP ${res.status}`);
  const d = await res.json();
  return d.erro ? null : { rua: d.logradouro || "", bairro: d.bairro || "", cidade: d.localidade || "", uf: d.uf || "" };
}
