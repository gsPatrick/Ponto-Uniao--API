import { z } from "zod";
import { tetoDe } from "../../config/conteudo/listas.js";
import { daLista, id, texto } from "../../utils/campos.js";
import { partes } from "../../utils/paginar.js";

export const listar = { query: z.object(partes()) };
/** Os pedidos e o tamanho do texto são do painel: quem confere é o service. */
export const pedir = { body: z.strictObject({ tipo: daLista("Escolha o que você quer."), texto: texto(tetoDe("pedidoDosDados")).default("") }) };
export const porId = { params: z.object({ id }) };
