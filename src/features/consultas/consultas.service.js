import { consultarCepBrasil } from "../../providers/brasilapi/index.js";
import { consultarCepViaCep } from "../../providers/viacep/index.js";
import { foraDoAr, naoExiste } from "../../utils/app-error.js";
import { memoria } from "../../utils/http.js";
import { log } from "../../utils/log.js";

const guardados = memoria({ prazoMs: 30 * 864e5 });
/** ViaCEP e, se ele cair, BrasilAPI. */
export async function enderecoDoCep(cep) {
  const antes = guardados.ler(cep);
  if (antes) return antes;
  for (const fonte of [consultarCepViaCep, consultarCepBrasil]) {
    let achado;
    try { achado = await fonte(cep); } catch (e) { log.warn({ motivo: e.message }, "consulta de CEP falhou"); continue; }
    if (!achado) throw naoExiste("Este CEP não existe. Confira os números.");
    return guardados.guardar(cep, achado);
  }
  throw foraDoAr();
}
