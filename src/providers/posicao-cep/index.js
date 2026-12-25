import { buscar } from "../../utils/http.js";

const noBrasil = (lat, lon) => lat > -34 && lat < 6 && lon > -74.1 && lon < -28;
/** Posição da rua do CEP. Só o CEP sai daqui: nome, número e complemento nunca. null se ele não existe; erro se está fora do ar. */
export async function consultarPosicao(cep) {
  const res = await buscar(`https://cep.awesomeapi.com.br/json/${cep}`, { espera: 4000 });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`AwesomeAPI ${res.status}`);
  const d = await res.json();
  const [latitude, longitude] = [Number.parseFloat(d.lat), Number.parseFloat(d.lng)];
  return noBrasil(latitude, longitude) ? { latitude, longitude } : null;
}
