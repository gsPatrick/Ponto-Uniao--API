/** O saldo de todas as unidades, para a equipe. As somas usam a mesma conta de /dinheiro/caixa: sem filtro, dão o mesmo número. */
import { contem, palavras, semAcentoSql } from "../../utils/busca.js";
import { reais } from "../../utils/horas.js";
import { emPartes } from "../../utils/paginar.js";
import { agora } from "../../utils/relogio.js";
import { EM_MISSOES, RESERVADO } from "../equipe-dinheiro/equipe-caixa.service.js";
import { consulta } from "../ganhos/ganhos-lista.service.js";
import { regrasAgora } from "../regras/regras.service.js";
import { porEmpresa } from "./recarga-conferir.service.js";
import { COM_SALDO_BAIXO, pagaComSaldo, recargasAbertas } from "./saldo-baixo.service.js";
import { NA_SITUACAO, ORDENS } from "./saldo-filtros.js";

/** Unidade removida ou empresa encerrada só aparece se ainda tem dinheiro. A dívida de um modo não some com o saldo do outro: por isso `devendo` à parte. */
async function filtrar({ situacao, busca, empresa }) {
  const { FATURA_LIGADA, SALDO_BAIXO } = (await regrasAgora()).valores, f = porEmpresa(busca, "u.empresa_id");
  const valores = { ...f.valores, empresa, minimo: SALDO_BAIXO * 100, agora: agora() };
  const noNome = palavras(busca).map((p, i) => { valores[`n${i}`] = contem(p); return `${semAcentoSql("e.nome || ' ' || u.nome")} LIKE :n${i}`; });
  const onde = [empresa && "AND u.empresa_id = :empresa", f.onde && `AND ((${noNome.join(" AND ")}) OR (true ${f.onde}))`].filter(Boolean).join(" ");
  const COM = `WITH em_missoes AS (${EM_MISSOES}), reservas AS (SELECT unidade_id, sum(${RESERVADO})::bigint AS centavos FROM em_missoes WHERE paga_antes GROUP BY 1),
    livro AS (SELECT unidade_id, sum(s)::bigint AS saldo, sum(greatest(0, s))::bigint AS positivo, (-sum(least(0, s)))::bigint AS devendo FROM (SELECT unidade_id, sum(centavos) AS s FROM movimentos GROUP BY unidade_id, modo) p GROUP BY 1),
    linhas AS (SELECT * FROM (SELECT u.id, u.nome, u.removida_em IS NOT NULL AS removida, e.id AS empresa_id, e.nome AS empresa, e.cnpj, e.situacao, e.modo, coalesce(l.saldo, 0) AS saldo, coalesce(l.positivo, 0) AS positivo, coalesce(l.devendo, 0) AS devendo, coalesce(r.centavos, 0) AS reservado,
        u.id IN (SELECT u.id ${COM_SALDO_BAIXO} ${pagaComSaldo(FATURA_LIGADA)}) AS baixo
      FROM unidades u JOIN empresas e ON e.id = u.empresa_id LEFT JOIN livro l ON l.unidade_id = u.id LEFT JOIN reservas r ON r.unidade_id = u.id WHERE true ${onde}) x
      WHERE ((NOT removida AND situacao <> 'encerrada') OR positivo > 0 OR devendo > 0 OR reservado > 0) ${NA_SITUACAO[situacao]})`;
  return { valores, COM };
}
export async function linhasDeSaldo(q) {
  const { valores, COM } = await filtrar(q);
  const [linhas, [soma]] = await Promise.all([
    consulta(`${COM} SELECT * FROM linhas ORDER BY ${ORDENS[q.ordem]} LIMIT :limite OFFSET :cursor`, { ...valores, limite: q.limite, cursor: q.cursor }),
    consulta(`${COM} SELECT count(*)::int AS total, count(DISTINCT empresa_id)::int AS empresas, coalesce(sum(positivo), 0)::bigint AS saldo, coalesce(sum(devendo), 0)::bigint AS devendo, coalesce(sum(reservado), 0)::bigint AS reservado FROM linhas`, valores),
  ]);
  return { linhas, soma };
}
export async function listarSaldos(q) {
  const { linhas, soma } = await linhasDeSaldo(q), aberta = await recargasAbertas(linhas.map((l) => l.id));
  return {
    soma: { saldo: reais(soma.saldo), devendo: reais(soma.devendo), reservado: reais(soma.reservado), empresas: soma.empresas },
    ...emPartes(linhas.map((l) => ({
      empresa: { id: l.empresa_id, nome: l.empresa, cnpj: l.cnpj, situacao: l.situacao }, unidade: { id: l.id, nome: l.nome, removida: l.removida }, modo: l.modo,
      saldo: reais(l.saldo), devendo: reais(l.devendo), reservado: reais(l.reservado), baixo: l.baixo, recarga: aberta(l.id),
    })), soma.total, q),
  };
}
