import { env } from "../../config/env.js";

/** O ambiente que pode valer aqui. Credencial de teste nunca vale em produção, nem o contrário. */
export const AMBIENTE = env.producao ? "producao" : "teste";
/** O que o dono lê antes de confirmar o teste. */
export const AO_TESTAR = "O teste cria um código Pix de R$ 0,01 e cancela em seguida, para conferir se a chave é desta conta. Nenhum dinheiro é movido, mas o código aparece no histórico da Efí.";
export const CERTIFICADO_MAX = 20_000; // bytes
