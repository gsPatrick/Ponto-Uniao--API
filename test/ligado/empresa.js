/** O que as páginas da empresa precisam para usar cada ação de verdade: uma loja com uma pessoa em cada situação. Quem chama é contas.js. */
import { randomUUID } from "node:crypto";
import { modelos as M, novaMissao } from "../apoio/index.js";
import { agora } from "../../src/utils/relogio.js";
import { diaEm } from "../../src/utils/tempo.js";

const ido = (h) => new Date(+agora() + h * 36e5);
const hora = (m, h) => { const min = (m.inicioMin + h * 60) % 1440; return `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`; };
/** autonomo e empresa: os criadores de contas.js. Cada teste usa uma missão, e uma função diferente para achar na tela. */
export async function semearEmpresa({ autonomo, empresa, pix }) {
  const loja = await empresa("empresa-equipe@exemplo.com", "Mercado da Equipe", ["Centro"]), [u] = loja.unidades;
  await M.Movimento.create({ unidadeId: u.id, tipo: "recarga", centavos: 500000, por: "Sônia Prates", texto: "Pix", chave: randomUUID(), em: agora() });
  const nova = async (funcao, emHoras, gente) => {
    const m = await novaMissao({ empresa: loja.empresa, unidade: u, emHoras, funcao, vagas: gente.length + 1, taxaPct: 10, notas: "Procure a Sônia na entrada." });
    for (const [email, nome, situacao, campos] of gente) await M.Participacao.create({ missaoId: m.id, contaId: (await autonomo(`${email}@exemplo.com`, nome, pix)).id, situacao, ...campos?.(m) });
    return m;
  };
  const feita = () => ({ entradaEm: ido(-30), saidaEm: ido(-26) }), relato = (m) => ({ acerto: { stage: "loja", kind: "horario", hours: 3, from: hora(m, 0), to: hora(m, 3), reason: "esqueci", text: "Esqueci de sair", on: diaEm(agora()) } });
  await nova("caixa", -30, [["eq-caio", "Caio Horta", "finalizada", feita], ["eq-dani", "Dani Prado", "finalizada", feita]]);
  await nova("reposicao", -31, [["eq-edu", "Edu Falta", "confirmada"], ["eq-flor", "Flor Relato", "analise", relato]]);
  await nova("limpeza", -1, [["eq-gabi", "Gabi Porta", "confirmada"], ["eq-hugo", "Hugo Dentro", "presente", () => ({ entradaEm: ido(-1) })]]);
  // Fora da janela da base: 90 dias atrás e daqui a 30
  await nova("estoque", -90 * 24, [["eq-iara", "Iara Antiga", "finalizada", () => ({ entradaEm: ido(-90 * 24), saidaEm: ido(-90 * 24 + 4), horasOkEm: ido(-89 * 24), valorCentavos: 8000 })]]);
  await nova("caixa", 30 * 24, []);
  const sai = await empresa("empresa-sai@exemplo.com", "Loja de Uma Pessoa", ["Centro"]);
  await M.Gestor.create({ empresaId: sai.empresa.id, contaId: null, nome: "Convite Antigo", email: "convite-antigo@exemplo.com", papel: "gerente", conviteHash: "x".repeat(64), conviteVenceEm: ido(48) });
}
