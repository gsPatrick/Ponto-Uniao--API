import { funcao } from "../../config/funcoes.js";
import { Arquivo, sequelize } from "../../models/index.js";
import { linhaDe } from "../../utils/endereco.js";
import { mudou } from "../avisos/avisar.service.js";
import { conferirLimite, escolher } from "../conteudo/listas.service.js";
import { posicionar } from "../consultas/posicao.service.js";
import { enderecoFoto } from "../fotos/foto-endereco.service.js";
import { PAPEL } from "../fotos/fotos.constants.js";
import { CONQUISTAS } from "../missoes/missoes.constants.js";
import { fichaDe } from "../missoes/requisitos.service.js";
import { funcoesLivres } from "../reputacao/pontuacao.service.js";
import { perfilBase } from "./perfil-base.service.js";

export async function salvarPerfil(autonomo, conta, pedido) {
  const mudancas = { ...pedido };
  if (mudancas.transporte) mudancas.transporte = (await escolher("opcoes", "transporte", mudancas.transporte, { campo: "transporte", erro: "Escolha uma das opções.", atual: autonomo.transporte })).id;
  await conferirLimite("apresentacao", mudancas.bio, "bio"); await conferirLimite("experiencias", mudancas.experiencias, "experiencias");
  // Quem manda só a linha troca o endereço inteiro: as partes antigas seriam de outro lugar.
  if (mudancas.enderecoPartes) mudancas.endereco = linhaDe(mudancas.enderecoPartes);
  else if (mudancas.endereco !== undefined && mudancas.endereco !== autonomo.endereco) mudancas.enderecoPartes = {};
  // A posição era a do endereço antigo: distância errada é pior que nenhuma.
  const outroEndereco = mudancas.endereco !== undefined && mudancas.endereco !== autonomo.endereco;
  // Com as partes, CEP que não veio é CEP que não mudou: a tela só manda o que mudou, e trocar o número não muda o lugar.
  const cep = mudancas.cep ?? (outroEndereco && !pedido.enderecoPartes ? "" : autonomo.cep);
  const mudouLugar = cep !== autonomo.cep || (outroEndereco && !cep);
  await sequelize.transaction(async (transaction) => {
    await autonomo.update({ ...mudancas, cep, ...(mudouLugar && { latitude: null, longitude: null }) }, { transaction });
    await mudou({ conta: conta.id }, transaction);
  });
  if (mudouLugar) { await posicionar(cep); await autonomo.reload(); }
  return perfilBase(autonomo, conta);
}
/** "Marina Alves Dias" vira "Marina D.": a loja não recebe o sobrenome inteiro aqui. */
const nomeCurto = (nome) => { const [primeiro, ...resto] = nome.trim().split(/\s+/); return resto.length ? `${primeiro} ${resto.at(-1)[0]}.` : primeiro; };

/** "Como a loja vê": nada de telefone, endereço, documento ou chave Pix. */
export async function perfilPublico(autonomo, conta) {
  const fotoLojas = conta.preferencias.fotoLojas !== false;
  const [ficha, foto] = await Promise.all([fichaDe(conta.id), fotoLojas && Arquivo.findOne({ where: { contaId: conta.id, papel: PAPEL[512], situacao: "pronto" }, attributes: ["id"] })]);
  return {
    name: nomeCurto(autonomo.apelido || autonomo.nome), foto: foto ? enderecoFoto(foto.id, "autonomo", 512) : "", fotoLojas,
    rating: ficha.nota, done: ficha.feitas, presence: ficha.presenca, isNew: ficha.presenca === null, trainings: ficha.cursos,
    bio: autonomo.bio, experiencias: autonomo.experiencias,
    funcoes: funcoesLivres(ficha).map((id) => ({ id, name: funcao(id).nome })),
    seals: Object.entries(CONQUISTAS).filter(([id]) => ficha.conquistas[id]).map(([id, c]) => ({ id, name: c.nome })),
  };
}
