import { diaEm } from "../../utils/tempo.js";
import { verTelefone } from "../../utils/telefone.js";
import { notasContestadas } from "../avaliacoes/avaliacoes-listar.service.js";
import { camposDaFoto } from "../fotos/foto-endereco.service.js";

/** Os campos de `settings` que são do perfil, com os nomes do front. */
export async function perfilBase(autonomo, conta) {
  const [foto, contestadas] = await Promise.all([camposDaFoto({ contaId: conta.id }), notasContestadas(conta.id)]);
  return {
    nome: autonomo.nome, apelido: autonomo.apelido, telefone: verTelefone(conta.celular), email: conta.email, endereco: autonomo.endereco, enderecoPartes: autonomo.enderecoPartes, cep: autonomo.cep.replace(/^(\d{5})(\d{3})$/, "$1-$2"),
    cepLocalizado: autonomo.latitude !== null, contatoNome: autonomo.contatoNome, contatoTelefone: verTelefone(autonomo.contatoTelefone), ...foto,
    bio: autonomo.bio, experiencias: autonomo.experiencias, transporte: autonomo.transporte,
    camisetaEm: autonomo.camisetaEm ? diaEm(autonomo.camisetaEm) : "",
    bloqueados: conta.preferencias.bloqueados ?? [], notasContestadas: contestadas,
  };
}
