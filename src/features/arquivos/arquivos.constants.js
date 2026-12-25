import { ARQUIVO_MB } from "../../config/regras.js";

/** Cada anexo do suporte tem o próprio papel: `anexo:<id>`. Quem abre é a conversa, e não o dono do arquivo. */
export const PAPEL_ANEXO = "anexo:";
export const ANEXO_MB = 5; // [C]
/** Foto de publicação: o rascunho, um por pessoa, e depois `comunidade:<publicação>`. Quem abre é a Comunidade. */
export const PAPEL_COMUNIDADE = "comunidade:";
export const ehAnexo = (papel) => papel.startsWith(PAPEL_ANEXO);
export const maximoMb = (papel) => (ehAnexo(papel) ? ANEXO_MB : ARQUIVO_MB);
