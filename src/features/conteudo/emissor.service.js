/** Quem assina um papel, com os dados e os textos da versão em que ele nasceu. Papel antigo não muda quando a equipe troca o nome, o telefone ou o rodapé. */
import { QueryTypes } from "sequelize";
import { sequelize } from "../../models/index.js";
import { verCnpj } from "../../utils/documentos.js";
import { emFila } from "../../utils/em-fila.js";
import { contatoEscrito } from "../../config/regras-texto/escrever.js";
import { preencher } from "../../config/regras-texto/frases.js";
import { conteudoAtual } from "./conteudo-atual.service.js";
import { conteudoDe, versaoDoConteudo } from "./conteudos-ler.service.js";

const falar = (contato) => (contato ? `Fale com a gente ${contato}.` : "");
/** O papel que nasce depois do registro, como o comprovante de uma fatura: a versão daquele momento, nunca antes da do registro. */
export async function versaoNoDia(em, minima) {
  const [{ versao }] = await sequelize.query("SELECT max(versao) AS versao FROM conteudos_versoes WHERE em <= :em", { replacements: { em }, type: QueryTypes.SELECT });
  return Math.max(versao ?? 0, minima);
}
/**
 * { titulo, observacao, rodape, contato, emissor: { razao, cnpj, endereco } }. Sem versão, o papel nasce agora.
 * O nome da taxa não vem aqui: este bloco também vai para o papel do trabalhador.
 */
export async function assinatura(qual, versao, dados = {}) {
  const v = versao ?? await versaoDoConteudo();
  const [empresa, contatos, papeis] = await emFila([() => conteudoDe("empresa", v), () => conteudoDe("contatos", v), () => conteudoDe("papeis", v)]);
  return {
    titulo: preencher(papeis[qual].titulo, dados), observacao: papeis[qual].observacao, rodape: empresa.papel, contato: falar(contatoEscrito(contatos)),
    emissor: { razao: empresa.razao, cnpj: empresa.cnpj && verCnpj(empresa.cnpj), endereco: empresa.endereco },
  };
}
export const nomeDaTaxaDe = async (versao) => (await conteudoDe("empresa", versao)).nomeDaTaxa;
/** Planilha é tirada agora e mistura meses: usa o nome de agora. */
export const nomeDaTaxa = async () => (await conteudoAtual()).empresa.nomeDaTaxa;
