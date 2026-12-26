/**
 * A imagem do seguro. Três passos, como no anexo: reservar o lugar, mandar o conteúdo para /arquivos/:id/conteudo e salvar o conteúdo `seguro` com o id.
 * A versão, o histórico e a auditoria são os do conteúdo. Imagem publicada não some: uma versão antiga pode voltar.
 */
import { randomUUID } from "node:crypto";
import { QueryTypes } from "sequelize";
import { sequelize } from "../../models/index.js";
import { ler } from "../../providers/armazenamento/index.js";
import { invalido, naoExiste } from "../../utils/app-error.js";
import { agora } from "../../utils/relogio.js";
import { PAPEL_SEGURO } from "../arquivos/arquivos.constants.js";
import { prepararEnvio } from "../arquivos/arquivos.service.js";

const consultar = (sql, replacements, transaction) => sequelize.query(sql, { replacements: { papel: `${PAPEL_SEGURO}%`, ...replacements }, type: QueryTypes.SELECT, transaction });
/** Alguma versão do seguro, a de agora ou uma antiga, usa o arquivo `a`. */
export const EM_ALGUMA_VERSAO = "EXISTS (SELECT 1 FROM conteudos_versoes v WHERE v.chave = 'seguro' AND v.valor->>'imagem' = a.id::text)";

export const preparar = (conta) => prepararEnvio(conta.id, PAPEL_SEGURO + randomUUID());
/** Ao salvar: só entra imagem do seguro que chegou inteira. Mexer na linha avisa a limpeza que ela deixou de ser sobra. */
export async function prenderImagem(id, transaction) {
  if (!id) return;
  const achou = await consultar("UPDATE arquivos SET atualizado_em = :agora WHERE id = :id AND papel LIKE :papel AND situacao = 'pronto' RETURNING id", { id, agora: agora() }, transaction);
  if (!achou.length) throw invalido("dado-invalido", "A imagem não chegou inteira. Envie de novo.", { campo: "imagem" });
}
/** Quem lê o seguro só abre imagem que já foi publicada. A equipe vê também a que acabou de enviar. */
export async function abrir(id, { daEquipe = false } = {}) {
  const [a] = await consultar(`SELECT a.id, a.mime FROM arquivos a WHERE a.id = :id AND a.papel LIKE :papel AND a.situacao = 'pronto' ${daEquipe ? "" : `AND ${EM_ALGUMA_VERSAO}`}`, { id });
  if (!a) throw naoExiste();
  return { mime: a.mime, conteudo: await ler(a.id) };
}
