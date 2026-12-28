import { DO_APARELHO } from "./conta.schema.js";

/** Só o que a pessoa mudou. Os padrões continuam no front. */
export const verPreferencias = (conta, sessao) => ({ ...conta.preferencias, ...sessao.preferencias, duasEtapas: conta.duasEtapas });

export async function salvarPreferencias(conta, sessao, mudancas) {
  const separar = (noAparelho) => Object.fromEntries(Object.entries(mudancas).filter(([k]) => DO_APARELHO.includes(k) === noAparelho));
  const [geral, daqui] = [separar(false), separar(true)];
  // `||` no banco junta só as chaves novas: dois aparelhos salvando juntos não se apagam.
  const juntar = (linha, novas) => Object.keys(novas).length && linha.constructor.update(
    { preferencias: linha.sequelize.literal(`preferencias || ${linha.sequelize.escape(JSON.stringify(novas))}::jsonb`) }, { where: { id: linha.id } });
  await Promise.all([juntar(conta, geral), juntar(sessao, daqui)]);
  await Promise.all([conta.reload(), sessao.reload()]);
  return verPreferencias(conta, sessao);
}
export async function restaurarPreferencias(conta, sessao) {
  const DADOS = ["meta", "reserva", "bloqueados", "vida", "nome", "guia", "conferidos"]; // são da pessoa, não opções: bloqueados são os dias da agenda
  await conta.update({ preferencias: Object.fromEntries(DADOS.filter((k) => conta.preferencias[k] !== undefined).map((k) => [k, conta.preferencias[k]])) });
  await sessao.update({ preferencias: {} });
  return verPreferencias(conta, sessao);
}
