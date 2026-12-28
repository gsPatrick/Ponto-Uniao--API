/**
 * npm run demo:apagar — tira a demonstração inteira e deixa o sistema novo, só com a conta do dono (mesmo e-mail e senha).
 * Só roda em banco que o demo:semear encheu, e só com CONFIRMO=apagar-tudo. Não tem volta. Reinicie a API depois.
 */
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { QueryTypes } from "sequelize";
import * as M from "../../src/models/index.js";
import { apagar } from "../../src/providers/armazenamento/index.js";
import { cadaUm } from "../../src/utils/cada-um.js";

const { sequelize } = M;
try {
  const marca = await M.Auditoria.findOne({ where: { acao: "demonstracao.semear" } });
  if (!marca) throw new Error("este banco não veio do demo:semear. Nada foi apagado.");
  const { email, senhaHash, celular } = await M.Conta.findByPk(marca.contaId);
  const [{ gente }] = await sequelize.query("SELECT count(*)::int AS gente FROM contas WHERE email NOT LIKE '%@exemplo.com' AND id <> :id", { replacements: { id: marca.contaId }, type: QueryTypes.SELECT });
  console.log(`Vão sair ${await M.Conta.count() - 1} contas e ${await M.Missao.count()} missões. ${gente ? `ATENÇÃO: ${gente} conta(s) não são de exemplo, e saem também. ` : ""}Fica só ${email}.`);
  if (process.env.CONFIRMO !== "apagar-tudo") throw new Error("nada foi apagado. Para apagar, rode de novo com CONFIRMO=apagar-tudo.");
  await cadaUm(await M.Arquivo.findAll({ attributes: ["id"], where: { situacao: "pronto" } }), ({ id }) => apagar(id));
  await sequelize.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public");
  if (spawnSync(process.execPath, [fileURLToPath(new URL("../migrate.js", import.meta.url))], { stdio: ["ignore", "ignore", "inherit"] }).status) throw new Error("o banco ficou vazio, mas as tabelas não voltaram. Rode npm run migrate.");
  await M.Conta.create({ tipo: "equipe", email, senhaHash, celular, emailConfirmadoEm: new Date(), duasEtapas: true, donoEquipe: true, preferencias: { guia: "dados" } });
  console.log("Pronto. Reinicie a API.");
} catch (e) { console.error("Não deu:", e.message); process.exitCode = 1; }
await sequelize.close(); process.exit();
