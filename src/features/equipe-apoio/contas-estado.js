/** O que vale para uma conta agora, em SQL: a lista, os totais e os filtros usam as mesmas contas. `x` é a conta da pessoa ou a empresa. */

// `IN`, e não `EXISTS`: o banco lê os alertas e as suspensões uma vez só, e não uma vez por conta. Com 5 mil contas, 460 ms viraram 30.
const SUSPENSA = "x.id IN (SELECT s.conta_id FROM suspensoes s WHERE s.encerrada_em IS NULL AND s.fim_em > :agora)";
const VERIFICANDO = { autonomo: "x.id IN (SELECT al.conta_id FROM alertas al WHERE al.conta_id IS NOT NULL AND al.empresa_id IS NULL AND al.trava AND al.situacao <> 'limpo')", empresa: "x.id IN (SELECT al.empresa_id FROM alertas al WHERE al.empresa_id IS NOT NULL AND al.trava AND al.situacao <> 'limpo')" };
const SAINDO = { autonomo: "x.exclusao_pedida_em IS NOT NULL", empresa: "(x.encerramento_pedido_em IS NOT NULL AND x.encerrada_em IS NULL)" }; // a da empresa é a da fila `encerramentos`
const estados = (area) => {
  const outras = { ...(area === "autonomo" && { suspensas: SUSPENSA }), verificacao: VERIFICANDO[area], saindo: SAINDO[area] };
  return { ativas: `(x.situacao = 'ativa' AND NOT (${Object.values(outras).join(" OR ")}))`, ...outras, ...(area === "empresa" && { bloqueadas: "x.situacao = 'bloqueada'" }), desativadas: "x.situacao IN ('desativada','encerrada')" };
};
/** Uma conta pode estar em mais de um: só `ativas` é de quem não está em nenhum outro. */
export const ESTADOS = { autonomo: estados("autonomo"), empresa: estados("empresa") };
export const NOMES_ESTADOS = [...new Set(Object.values(ESTADOS).flatMap(Object.keys))];
