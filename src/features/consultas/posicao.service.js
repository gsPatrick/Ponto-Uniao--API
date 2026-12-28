/** Onde fica cada CEP, para dizer a distância até a missão. Cada CEP é perguntado uma vez e fica guardado. */
import { QueryTypes } from "sequelize";
import { sequelize } from "../../models/index.js";
import { consultarPosicao } from "../../providers/posicao-cep/index.js";
import { acordar } from "../../queues/acordar.js";
import { cadaUm } from "../../utils/cada-um.js";
import { mudou } from "../avisos/avisar.service.js";
import { log } from "../../utils/log.js";
import { agora, daqui } from "../../utils/relogio.js";

const TENTA_DE_NOVO_DIAS = 30; // CEP novo pode demorar a aparecer no serviço
const POR_VEZ = 100;
const rodar = (sql, replacements, type = QueryTypes.UPDATE) => sequelize.query(sql, { replacements, type });

async function posicaoDoCep(cep) {
  const [antes] = await rodar("SELECT latitude, longitude, cidade, uf, em FROM posicoes_cep WHERE cep = :cep", { cep }, QueryTypes.SELECT);
  if (antes && (antes.latitude !== null ? antes.cidade !== null : antes.em > daqui({ dias: -TENTA_DE_NOVO_DIAS }))) return antes;
  const p = (await consultarPosicao(cep).catch((e) => { if (antes?.latitude == null) throw e; return antes; })) ?? { latitude: antes?.latitude ?? null, longitude: antes?.longitude ?? null, cidade: "", uf: "" };
  await rodar("INSERT INTO posicoes_cep (cep, latitude, longitude, cidade, uf, em) VALUES (:cep, :latitude, :longitude, :cidade, :uf, :em) ON CONFLICT (cep) DO UPDATE SET latitude = excluded.latitude, longitude = excluded.longitude, cidade = excluded.cidade, uf = excluded.uf, em = excluded.em", { cep, latitude: p.latitude, longitude: p.longitude, cidade: p.cidade, uf: p.uf, em: agora() }, QueryTypes.INSERT);
  return p;
}
/** Leva a posição do CEP a quem ainda não tem: pessoas, unidades e as missões por começar dessas unidades. */
async function aplicar(cep) {
  const { latitude, longitude } = await posicaoDoCep(cep);
  if (latitude === null) return;
  const [pessoas] = await rodar("UPDATE autonomos SET latitude = :latitude, longitude = :longitude WHERE cep = :cep AND latitude IS NULL RETURNING conta_id AS conta", { cep, latitude, longitude }, QueryTypes.RAW);
  const [unidades] = await rodar("UPDATE unidades SET latitude = :latitude, longitude = :longitude WHERE regexp_replace(cep, '\\D', '', 'g') = :cep AND latitude IS NULL RETURNING id AS unidade, empresa_id AS empresa", { cep, latitude, longitude }, QueryTypes.RAW);
  await levarAsMissoes();
  // Veio da fila: a tela já abriu sem a distância e precisa buscar de novo.
  for (const quem of [...pessoas, ...unidades]) await mudou(quem);
}
const levarAsMissoes = () => rodar(`UPDATE missoes m SET latitude = u.latitude, longitude = u.longitude FROM unidades u
  WHERE u.id = m.unidade_id AND m.latitude IS NULL AND u.latitude IS NOT NULL AND m.endereco = u.endereco AND m.fim_em > :agora`, { agora: agora() });

/**
 * Chamar depois de gravar. CEP que já conhecemos é aplicado aqui, só com o banco. O novo depende de um serviço de fora:
 * vai para a fila, e quem está salvando o endereço não espera. Serviço fora do ar não atrapalha ninguém: a tarefa tenta de novo.
 */
export async function posicionar(cep) {
  if (!/^\d{8}$/.test(cep || "")) return;
  const agoraMesmo = () => aplicar(cep).catch((e) => log.warn({ motivo: e.message }, "posição do CEP falhou"));
  const [conhecido] = await rodar("SELECT 1 FROM posicoes_cep WHERE cep = :cep AND latitude IS NOT NULL AND cidade IS NOT NULL", { cep }, QueryTypes.SELECT);
  await (conhecido ? agoraMesmo() : acordar("posicoes", { noTeste: agoraMesmo }));
}

export async function posicionarPendentes() {
  const lista = await rodar(`SELECT DISTINCT x.cep FROM (
      SELECT cep FROM autonomos WHERE latitude IS NULL AND cep <> ''
      UNION SELECT regexp_replace(cep, '\\D', '', 'g') FROM unidades WHERE latitude IS NULL AND removida_em IS NULL AND cep <> ''
      UNION SELECT cep FROM posicoes_cep WHERE latitude IS NOT NULL AND cidade IS NULL) x
    LEFT JOIN posicoes_cep p ON p.cep = x.cep
    WHERE x.cep ~ '^[0-9]{8}$' AND (p.cep IS NULL OR p.latitude IS NOT NULL OR p.em <= :limite) LIMIT ${POR_VEZ}`, { limite: daqui({ dias: -TENTA_DE_NOVO_DIAS }) }, QueryTypes.SELECT);
  const feitos = await cadaUm(lista, ({ cep }) => aplicar(cep), { juntos: 2 });
  await levarAsMissoes();
  return feitos;
}
