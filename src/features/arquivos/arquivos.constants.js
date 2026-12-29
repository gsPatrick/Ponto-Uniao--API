import { regra } from "../../config/regras.js";

/** Cada anexo do suporte tem o próprio papel: `anexo:<id>`. Quem abre é a conversa, e não o dono do arquivo. */
export const PAPEL_ANEXO = "anexo:";
const SEGURO_MB = 5; // imagem do seguro: só a equipe envia
/** Contrato e procuração são da empresa: quem enviou sai, eles ficam. */
export const DA_EMPRESA = ["contrato", "procuracao", "doc:contrato-social", "doc:procuracao"];
/** O que prova quem é a pessoa. Foto de perfil e anexo não entram. */
export const ehDocumento = (papel) => papel.startsWith("doc:") || ["frente", "verso", "selfie", "carteira"].includes(papel);
/** Foto de publicação: o rascunho, um por pessoa, e depois `comunidade:<publicação>`. Quem abre é a Comunidade. */
export const PAPEL_COMUNIDADE = "comunidade:";
/** Imagem do seguro: cada uma tem o próprio papel, `seguro:<id>`, porque versão antiga pode voltar. Quem abre é a rota do seguro. */
export const PAPEL_SEGURO = "seguro:";
/** O que a equipe anexa em uma aula: `curso:<id>`. Quem abre é a rota dos cursos. */
export const PAPEL_CURSO = "curso:";
export const ehDoCurso = (papel) => papel.startsWith(PAPEL_CURSO);
export const ehDoSeguro = (papel) => papel.startsWith(PAPEL_SEGURO);
export const ehAnexo = (papel) => papel.startsWith(PAPEL_ANEXO);
export const maximoMb = (papel) => (ehDoSeguro(papel) ? SEGURO_MB : ehAnexo(papel) ? regra.ANEXO_MB : regra.ARQUIVO_MB);
