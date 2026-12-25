/** Vagas que a pessoa pode ver, já filtradas, ordenadas e paginadas pelo banco. Mesmas regras de `matches` e `finds`, do front. */
import { QueryTypes } from "sequelize";
import { FUNCOES } from "../../config/funcoes.js";
import { sequelize } from "../../models/index.js";
import { agora } from "../../utils/relogio.js";
import { kmSql, retangulo } from "../../utils/distancia.js";
import { pedeCursoSql } from "../../utils/regra-sql.js";
import { naJanelaSql, semChoqueSql } from "./janela.service.js";
import { ehId, ehNumero, fazerCursor, lerCursor } from "../../utils/cursor-chaves.js";

const LONGE = 1e9; // sem posição vai para o fim da ordem por distância
const DENTRO = "p.missao_id = m.id AND p.situacao NOT IN ('saiu','perdeu')";
const OCUPADAS = `(SELECT count(*) FROM participacoes p WHERE ${DENTRO})`;
const ESTADO = { abertas: `AND ${OCUPADAS} < m.vagas`, lotadas: `AND ${OCUPADAS} >= m.vagas`, todas: "" };
const INICIO = "extract(epoch FROM inicio_em)::float8";
const KM = `coalesce(km, ${LONGE})::float8`;
const ORDEM = { perto: [KM, INICIO, "0::float8"], valor: ["-valor", KM, INICIO], cedo: [INICIO, KM, "0::float8"] };

const COM = "áàâãäéèêëíìîïóòôõöúùûüçñ";
const SEM = "aaaaaeeeeiiiiooooouuuucn";
const semAcento = (v) => v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const palavras = (busca = "") => semAcento(busca).split(/\s+/).filter(Boolean);

function filtrar(f, cursos, bind) {
  const onde = [];
  const por = (sql, nome, valor) => { bind[nome] = valor; onde.push(sql); };
  if (f.distancia !== "todas" && bind.lat != null) por("(km IS NULL OR km <= $distancia)", "distancia", Number(f.distancia));
  if (Number(f.minimo)) por("valor >= $minimo", "minimo", Number(f.minimo) * 100);
  if (f.funcoes?.length) por("funcao = ANY($funcoes::text[])", "funcoes", f.funcoes);
  if (f.dias?.length) por("extract(dow FROM dia)::int = ANY($dias::int[])", "dias", f.dias.map(Number));
  if (f.periodos?.length) por("(CASE WHEN inicio_min < 720 THEN 'manha' WHEN inicio_min < 1080 THEN 'tarde' ELSE 'noite' END) = ANY($periodos::text[])", "periodos", f.periodos);
  if (f.bloqueados?.length) por("NOT dia::text = ANY($bloqueados::text[])", "bloqueados", f.bloqueados);
  if (f.liberadas) {
    bind.cursos = cursos;
    onde.push("(NOT pede_curso OR funcao = ANY($cursos::text[]))"); // pela regra da publicação, como na reserva
    onde.push("NOT EXISTS (SELECT 1 FROM jsonb_array_elements_text(coalesce(exige->'trainings', '[]'::jsonb)) c WHERE NOT c = ANY($cursos::text[]))");
  }
  palavras(f.busca).forEach((palavra, i) => {
    bind[`palavra${i}`] = palavra;
    por(`(funcao = ANY($funcoes${i}::text[]) OR position($palavra${i} IN texto) > 0)`, `funcoes${i}`, FUNCOES.filter((x) => semAcento(x.nome).includes(palavra)).map((x) => x.id));
  });
  return onde;
}

/** O começo da consulta, com as missões que a pessoa pode ver. Preenche `bind`. */
function visiveis({ posicao, cursos }, f, bind, nome = "vagas") {
  const temLugar = "lat" in bind, visivel = [];
  if (temLugar && f.distancia !== "todas") {
    // Folga de 100 m: a distância mostrada tem uma casa.
    Object.assign(bind, retangulo(posicao, Number(f.distancia) + 0.1));
    visivel.push("AND (m.latitude IS NULL OR m.longitude IS NULL OR (m.latitude BETWEEN $latMin AND $latMax AND m.longitude BETWEEN $lonMin AND $lonMax))");
  }
  if (f.unidade) { bind.unidade = f.unidade; visivel.push("AND m.unidade_id = $unidade"); }
  if (f.menos) { bind.menos = f.menos; visivel.push("AND m.id <> $menos"); }
  if (f.lista) { bind.lista = [f.lista].flat(); visivel.push("AND l.conta_id = $contaId AND l.tipo = ANY($lista::text[])"); }
  else visivel.push(`AND ${naJanelaSql("$agora")} AND ${semChoqueSql("$contaId")}`);
  const onde = filtrar(f, cursos, bind);
  return `${nome} AS (
      SELECT m.id, m.dia, m.inicio_em, m.inicio_min, m.funcao, m.exige, ${f.liberadas ? pedeCursoSql("m.regra_versao", "m.funcao") : "NULL::boolean"} AS pede_curso, (m.valor_hora_centavos * m.duracao_min / 60.0)::float8 AS valor, ${f.lista ? "l.tipo" : "NULL::text"} AS tipo,
        ${temLugar ? kmSql("$lat::float8", "$lon::float8") : "NULL::float8"} AS km,
        translate(lower(e.nome || ' ' || u.nome || ' ' || m.endereco), '${COM}', '${SEM}') AS texto
      FROM missoes m JOIN empresas e ON e.id = m.empresa_id JOIN unidades u ON u.id = m.unidade_id ${f.lista ? "JOIN listas_pessoa l ON l.missao_id = m.id" : ""}
      WHERE m.cancelada_em IS NULL AND m.inicio_em > $agora AND e.situacao <> 'desativada'
        AND NOT EXISTS (SELECT 1 FROM relacoes r WHERE r.empresa_id = m.empresa_id AND r.conta_id = $contaId AND r.tipo IN ('bloqueado','escondida'))
        AND NOT EXISTS (SELECT 1 FROM participacoes p WHERE ${DENTRO} AND p.conta_id = $contaId)
        ${ESTADO[f.estado]} ${visivel.join(" ")}
    ), ${nome}_servem AS (SELECT * FROM ${nome} WHERE ${onde.join(" AND ") || "true"})`;
}
const comeco = (contaId, p) => ({ contaId, agora: agora(), ...(p?.latitude != null && p?.longitude != null && { lat: p.latitude, lon: p.longitude }) });
/** Para abrir o aplicativo, em uma ida ao banco: as marcadas (salvas, depois "avise-me") e as mais perto. Devolve os ids nessa ordem; um id pode repetir. */
export async function vagasDaAbertura({ contaId, posicao }, { distancia, marcadas, perto }) {
  const bind = { ...comeco(contaId, posicao), marcadas, perto }, sem = { estado: "todas" };
  const ordena = (nome) => { const [a, b, c] = ORDEM[nome]; return `${a}, ${b}, ${c}, id`; };
  // As marcadas primeiro: elas não usam a distância, e o retângulo é só das outras.
  const partes = [visiveis({ posicao }, { ...sem, distancia: "todas", lista: ["salva", "avise"] }, bind, "marcadas"), visiveis({ posicao }, { ...sem, distancia }, bind, "perto")];
  const linhas = await sequelize.query(`WITH ${partes.join(", ")}
    SELECT id, vez, n FROM (SELECT id, CASE tipo WHEN 'salva' THEN 1 ELSE 2 END AS vez, row_number() OVER (PARTITION BY tipo ORDER BY ${ordena("cedo")}) AS n FROM marcadas_servem) x WHERE n <= $marcadas
    UNION ALL SELECT id, 3, row_number() OVER () FROM (SELECT id FROM perto_servem ORDER BY ${ordena("perto")} LIMIT $perto) y ORDER BY 2, 3`, { bind, type: QueryTypes.SELECT });
  return linhas.map((l) => l.id);
}

/**
 * f: { estado, ordem, dia, distancia, minimo, funcoes, dias, periodos, liberadas, bloqueados, busca, unidade, menos, lista }
 * lista: "salva" ou "avise" traz só as que a pessoa marcou, mesmo as que ainda não abriram ou que batem com outra reserva: a tela diz por quê.
 * Devolve { linhas: [{ id, km }], proximo, total, porDia }.
 */
export async function buscarVagas({ contaId, posicao, cursos = [] }, f, { limite, cursor, contar = true }) {
  const chaves = lerCursor(cursor, f.ordem, [ehNumero, ehNumero, ehNumero, ehId]);
  const bind = comeco(contaId, posicao), base = `WITH ${visiveis({ posicao, cursos }, f, bind)}`;
  const [k1, k2, k3] = ORDEM[f.ordem];
  const pagina = { ...bind, limite: limite + 1, ...(f.dia && { dia: f.dia }), ...(chaves && { c1: chaves[0], c2: chaves[1], c3: chaves[2], c4: chaves[3] }) };
  const [linhas, dias] = await Promise.all([
    sequelize.query(`${base} SELECT id, km, ${k1} AS k1, ${k2} AS k2, ${k3} AS k3 FROM vagas_servem
      WHERE ${f.dia ? "dia = $dia::date" : "true"} ${chaves ? `AND (${k1}, ${k2}, ${k3}, id) > ($c1::float8, $c2::float8, $c3::float8, $c4::uuid)` : ""}
      ORDER BY k1, k2, k3, id LIMIT $limite`, { bind: pagina, type: QueryTypes.SELECT }),
    contar ? sequelize.query(`${base} SELECT dia::text AS dia, count(*)::int AS n FROM vagas_servem GROUP BY dia ORDER BY dia`, { bind, type: QueryTypes.SELECT }) : [],
  ]);
  const mais = linhas.length > limite && linhas.pop() && linhas.at(-1);
  return {
    linhas, proximo: mais ? fazerCursor(f.ordem, [mais.k1, mais.k2, mais.k3, mais.id]) : null,
    total: f.dia ? dias.find((d) => d.dia === f.dia)?.n || 0 : dias.reduce((t, d) => t + d.n, 0),
    porDia: Object.fromEntries(dias.map((d) => [d.dia, d.n])),
  };
}
