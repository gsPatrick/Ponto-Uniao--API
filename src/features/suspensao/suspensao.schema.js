import { z } from "zod";
import { daLista, texto } from "../../utils/campos.js";
import { tetoDe } from "../../config/conteudo/listas.js";

// O motivo e o tamanho do texto são do painel: quem confere é o service. `on` vem na tela, mas quem diz o dia é o servidor.
export const justificar = { body: z.strictObject({ reason: daLista("Escolha um motivo."), text: texto(tetoDe("justificativa")).default(""), on: z.string().max(10).optional() }) };
