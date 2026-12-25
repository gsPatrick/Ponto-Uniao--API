/**
 * Faz a rodada acontecer em outra hora: `npm test -- --hora=23:57` ou `--hora=2027-01-31T23:57`, sempre em Brasília.
 * Mostra o teste que só passa em certo horário. O relógio do Postgres não muda: uma falha aqui pode ser só a
 * diferença entre os dois relógios, então confirme antes de chamar de defeito.
 */
const Real = Date, pedido = process.env.TESTE_HORA;
if (pedido) {
  const hoje = new Real().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
  let alvo = Real.parse(`${pedido.includes("T") ? pedido : `${hoje}T${pedido}`}:00-03:00`);
  if (!pedido.includes("T") && alvo < Real.now()) alvo += 864e5; // sempre para a frente: atrás do Postgres, o que acabou de nascer pareceria do futuro
  if (Number.isNaN(alvo)) throw new Error(`--hora=${pedido} não é uma hora. Use 23:57 ou 2027-01-31T23:57.`);
  // A diferença vale para todos os processos da rodada: o relógio anda, e não volta ao começo em cada um.
  const passo = Number(process.env.TESTE_HORA_PASSO ?? alvo - Real.now());
  process.env.TESTE_HORA_PASSO = String(passo);
  globalThis.Date = class Date extends Real {
    constructor(...a) { super(...(a.length ? a : [Real.now() + passo])); }
    static now() { return Real.now() + passo; }
  };
}
