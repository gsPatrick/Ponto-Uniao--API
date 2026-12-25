/** Uma cópia da API fechando os repasses. Só chamado por cenarios/disputas.js. */
import { bancoDeTeste } from "../apoio/banco-de-teste.js";

bancoDeTeste(process.env.DATABASE_URL, "_carga_test");
const { fecharRepasses } = await import("../../src/features/ganhos/repasse-semanal.service.js");
const { sequelize } = await import("../../src/models/index.js");
const { falhas } = await fecharRepasses();
await sequelize.close();
process.exitCode = falhas ? 1 : 0;
