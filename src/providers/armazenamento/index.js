/**
 * Onde ficam os arquivos: na pasta local ou no Cloudflare R2 (ARQUIVOS_MODO). Quem usa não sabe a diferença.
 * O conteúdo já sai cifrado daqui: quem tiver acesso à pasta ou ao bucket não lê nada. Por isso a leitura passa sempre pela API.
 */
import { env } from "../../config/env.js";
import { foraDoAr, naoExiste } from "../../utils/app-error.js";
import { cifrar, decifrar } from "../../utils/cripto.js";
import { log } from "../../utils/log.js";
import { criarLocal } from "./local.js";

const PRONTO = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
/** O nome guardado é só o id: nunca CPF, nome nem o nome original do arquivo. */
const certo = (id) => { if (!PRONTO.test(id)) throw new Error("id de arquivo inválido"); return id; };
/** A biblioteca do R2 só é carregada por quem usa o R2. */
const lugar = env.ARQUIVOS_MODO === "r2" ? (await import("./r2.js")).criarR2(env) : criarLocal(env.ARQUIVOS_PASTA);

/** O motivo fica no log; a pessoa lê uma frase, sem endereço nem detalhe da configuração. */
async function tentar(fazer, id, frase) {
  try { return await fazer(); } catch (e) {
    if (e.code === "sem-arquivo") { log.error({ arquivo: id }, "o banco aponta para um arquivo que não está no armazenamento"); throw naoExiste("Não encontramos este arquivo."); }
    log.error({ arquivo: id, modo: env.ARQUIVOS_MODO, codigo: e.code ?? e.name, status: e.status }, "o armazenamento falhou");
    throw foraDoAr(frase);
  }
}
export const guardar = async (id, conteudo) => { const fechado = cifrar(conteudo); return tentar(() => lugar.guardar(certo(id), fechado), id, "Não conseguimos guardar o arquivo agora. Tente de novo em instantes."); };
export const ler = async (id) => decifrar(await tentar(() => lugar.ler(certo(id)), id, "Não conseguimos abrir o arquivo agora. Tente de novo em instantes."));
/** Só a pasta local deixa envio pela metade: no R2, o arquivo aparece inteiro ou não aparece. */
export const limparInterrompidos = async (antesDe) => (await lugar.limparInterrompidos?.(antesDe)) ?? 0;
/** Apagar o que já não existe também dá certo. */
export const apagar = (id) => tentar(() => lugar.apagar(certo(id)), id, "Não conseguimos apagar o arquivo agora.");
