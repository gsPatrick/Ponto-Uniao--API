/**
 * Dados de uso: só de quem ligou "Ajudar a melhorar o aplicativo", e só a contagem. Quem abriu nunca é gravado.
 * A escolha é conferida aqui, e não na tela: um aplicativo antigo não envia por engano.
 */
import { QueryTypes } from "sequelize";
import { sequelize } from "../../config/database.js";
import { agora } from "../../utils/relogio.js";
import { diaEm, somarDias } from "../../utils/tempo.js";
import { verPreferencias } from "../conta/preferencias.service.js";
import { TELAS } from "./app.schema.js";

export async function contarUso(conta, sessao, { tela, aparelho, instalado }) {
  const area = { autonomo: "autonomo", gestor: "empresa" }[conta.tipo];
  if (verPreferencias(conta, sessao).melhorar !== true || !TELAS[area]?.includes(tela)) return;
  await sequelize.query(`INSERT INTO usos (dia, area, tela, aparelho, instalado) VALUES (:dia, :area, :tela, :aparelho, :instalado)
    ON CONFLICT (dia, area, tela, aparelho, instalado) DO UPDATE SET n = usos.n + 1`, { replacements: { dia: diaEm(agora()), area, tela, aparelho, instalado } });
}
/** Para a equipe: { de, ate, total, telas, aparelhos, instalado }, nos últimos `dias`. */
export async function verUso({ dias, area }) {
  const ate = diaEm(agora()), de = somarDias(ate, 1 - dias);
  const somar = (campos) => sequelize.query(`SELECT ${campos}, sum(n)::int AS vezes FROM usos WHERE dia BETWEEN :de AND :ate ${area ? "AND area = :area" : ""} GROUP BY ${campos} ORDER BY vezes DESC, ${campos}`, { replacements: { de, ate, area }, type: QueryTypes.SELECT });
  const [telas, aparelhos, instalado] = await Promise.all([somar("area, tela"), somar("aparelho"), somar("instalado")]);
  return { de, ate, total: telas.reduce((t, x) => t + x.vezes, 0), telas, aparelhos, instalado: instalado.find((x) => x.instalado)?.vezes ?? 0 };
}
