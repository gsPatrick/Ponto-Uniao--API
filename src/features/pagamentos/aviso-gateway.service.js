/**
 * O aviso da Efí. A resposta é rápida: confere o segredo do endereço, guarda os ids e devolve 200. Quem olha o que aconteceu é `avisos-tratar`.
 * Repetido, junto ou fora de ordem, o aviso vira uma linha só. O endereço tem o segredo: ele nunca vai para o log.
 */
import { CredencialGateway, sequelize } from "../../models/index.js";
import { abrirCredencial } from "../../providers/pagamentos/efi/aberta.js";
import { lerAvisoDaEfi } from "../../providers/pagamentos/efi/aviso.js";
import { AppError } from "../../utils/app-error.js";
import { agora } from "../../utils/relogio.js";

export async function guardarAviso(credencialId, { bruto, segredo }) {
  // Credencial que não existe ou desligada responde igual a segredo errado: quem sonda não descobre nada.
  const certo = await abrirCredencial(credencialId).then((c) => c.segredoDoAviso, (e) => { if (e instanceof AppError) return null; throw e; });
  const lista = lerAvisoDaEfi({ bruto, segredo }, certo);
  await sequelize.transaction(async (transaction) => {
    // Ordem fixa: dois avisos com os mesmos ids trocados não se travam.
    for (const { tipo, id } of [...lista].sort((a, b) => (a.id < b.id ? -1 : 1))) await sequelize.query(`INSERT INTO avisos_gateway (credencial_id, tipo, id_externo, proxima_em, criado_em) VALUES (:credencialId, :tipo, :id, :agora, :agora)
      ON CONFLICT (credencial_id, tipo, id_externo) WHERE situacao = 'espera' DO UPDATE SET vezes = avisos_gateway.vezes + 1, proxima_em = least(avisos_gateway.proxima_em, :agora), atualizado_em = :agora`, { replacements: { credencialId, tipo, id, agora: agora() }, transaction });
    await CredencialGateway.update({ avisoEm: agora() }, { where: { id: credencialId, avisoEm: null }, transaction });
  });
  return lista.length;
}
