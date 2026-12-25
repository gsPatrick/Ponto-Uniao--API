import { z } from "zod";
import { LUGARES_SEGURO } from "../../config/conteudo/seguro.js";
import { tetoDe } from "../../config/conteudo/listas.js";
import { id, texto } from "../../utils/campos.js";

const DIA = "Escolha hoje ou um dia que já passou.";
export const registrar = { body: z.strictObject({
  missao: id.nullish(), lugar: z.enum(LUGARES_SEGURO.map((l) => l.id), "Diga onde foi."), dia: z.iso.date(DIA), texto: texto(tetoDe("relatoDeAcidente")).min(10, "Escreva pelo menos 10 letras."),
}) };
export const porId = { params: z.object({ id }) };
