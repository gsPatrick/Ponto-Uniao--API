/** O automático ligado contra a Efí falsa, sem passar pela virada: grava a credencial ativa e aponta o sistema para ela. */
import { criarEfi } from "../../src/providers/pagamentos/efi/index.js";
import { usarEfiFalsa } from "../../src/providers/pagamentos/efi/aberta.js";
import { cifrarTexto, indice } from "../../src/utils/cripto.js";
import { agora } from "../../src/utils/relogio.js";
import { CHAVE, subirEfi } from "./efi-falsa.js";
import { atualizar } from "../../src/features/conteudo/conteudo-atual.service.js";
import { modelos as M } from "./index.js";

export { criarEfi };
export async function novaCredencial(f, { chavePix = CHAVE, situacao = "ativa", ...extra } = {}) {
  const valores = { ...f.credencial, chavePix }; delete valores.ambiente;
  return M.CredencialGateway.create({ provedor: "efi", ambiente: "teste", situacao, valoresCifrados: cifrarTexto(JSON.stringify(valores)), contaIndice: indice(`gateway:efi:teste:${chavePix}`), finais: { chavePix: "•••" }, certificadoDe: agora(), certificadoAte: new Date(+agora() + 300 * 864e5), testadaEm: agora(), testeOk: true, teste: [], ativadaEm: agora(), ...extra });
}
export async function subirGateway() { const f = await subirEfi(); const descer = f.descer; f.descer = async () => { usarEfiFalsa(undefined); await descer(); }; return f; }
/** Em cada teste, depois de limpar: a Efí falsa volta a zero e uma credencial nova passa a valer. */
export async function zerarGateway(f) {
  usarEfiFalsa(f.opcoes); f.defeito = null; f.resultado = () => "REALIZADO"; f.pedidos.length = 0; f.debitos.length = 0; f.cobs.clear(); f.envios.clear();
  return novaCredencial(f);
}
/** Publica direto uma versão com estas regras. Pular a conferência da virada é o que este arquivo existe para fazer: ela tem os testes dela. */
export async function regrasSemConferir(valores) {
  const ultima = await M.RegraVersao.findOne({ order: [["versao", "DESC"]] });
  await M.RegraVersao.create({ versao: ultima.versao + 1, valores: { ...ultima.valores, ...valores }, mudancas: [], por: null, porNome: "teste", motivo: "teste", ip: "", em: agora() }); await atualizar();
}
export const ligar = () => regrasSemConferir({ MODO_FINANCEIRO: "automatico" });
export const voltar = () => regrasSemConferir({ MODO_FINANCEIRO: "manual" });
export const enderecoDoAviso = (f, c, fim = "/pix") => `/v1/pagamentos/aviso/${c.id}/${f.credencial.segredoDoAviso}${fim}`;
