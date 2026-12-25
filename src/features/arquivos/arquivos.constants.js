import { ARQUIVO_MB } from "../../config/regras.js";

/** Cada anexo do suporte tem o próprio papel: `anexo:<id>`. Quem abre é a conversa, e não o dono do arquivo. */
export const PAPEL_ANEXO = "anexo:";
export const ANEXO_MB = 5; // [C]
export const ehAnexo = (papel) => papel.startsWith(PAPEL_ANEXO);
export const maximoMb = (papel) => (ehAnexo(papel) ? ANEXO_MB : ARQUIVO_MB);
