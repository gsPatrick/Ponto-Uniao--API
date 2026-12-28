/**
 * Fila de entrada. No pico, atender poucos por vez termina todos mais cedo do que abrir centenas ao mesmo tempo e deixar todos lentos.
 * Quem não cabe espera a vez; com a espera cheia ou longa demais, a resposta é 503 na hora, com o tempo para tentar de novo.
 */
import { env } from "../config/env.js";
import { AppError } from "../utils/app-error.js";

export const ESPERA_MS = 8000; // [EX] mais que isto, a pessoa já tocou de novo
const SOLTA_MS = 1500; // consulta de fora, arquivo grande e internet lenta não seguram o lugar dos outros
const TENTAR_EM = 3;
/** Tela aberta ao vivo não termina nunca, e o aviso do banco não pode ser recusado. */
const FORA = /\/v1\/(eventos|pagamentos\/aviso)(\/|\?|$)/;

/** `juntos`: quantos andam ao mesmo tempo. `esperando`: quantos podem aguardar. */
export function criarVez({ juntos, esperando, esperaMs = ESPERA_MS, soltaMs = SOLTA_MS }) {
  const fila = new Set();
  let andando = 0;
  const cheio = () => new AppError(503, "cheio", "Muita gente usando agora. Tente de novo em alguns segundos.", { espera: TENTAR_EM });
  function entrar(res, next) {
    andando += 1;
    let solto = false;
    const soltar = () => { if (solto) return; solto = true; clearTimeout(relogio); andando -= 1; chamar(); };
    const relogio = setTimeout(soltar, soltaMs);
    res.once("finish", soltar).once("close", soltar);
    next();
  }
  function chamar() {
    while (andando < juntos && fila.size) { const [primeiro] = fila; primeiro.ir(); }
  }
  return function vez(req, res, next) {
    if (FORA.test(req.originalUrl)) return next();
    if (andando < juntos && !fila.size) return entrar(res, next);
    if (fila.size >= esperando) return next(cheio());
    const sair = () => { clearTimeout(eu.relogio); fila.delete(eu); res.off("close", sair); };
    const eu = { ir: () => { sair(); entrar(res, next); }, relogio: setTimeout(() => { sair(); next(cheio()); }, esperaMs) };
    fila.add(eu);
    res.once("close", sair); // desistiu de esperar
  };
}
export const vez = criarVez({ juntos: Math.max(8, env.DATABASE_POOL * 2), esperando: env.PEDIDOS_JUNTOS });
