/** Um curso para cada função, porque a loja pode pedir qualquer um na missão, e dois que servem para todas. */
const TRAININGS = [
  { id: "caixa", name: "Operador de caixa", points: ["Confira o troco inicial com a loja antes de abrir.", "Chame a gerência em caso de cancelamento ou devolução.", "Nunca deixe o caixa aberto e sozinho."] },
  { id: "reposicao", name: "Reposição", points: ["Ponha na frente o que vence primeiro.", "Produto vencido, amassado ou aberto sai da prateleira. Entregue para a loja.", "Não deixe caixas nem carrinhos fechando o corredor."] },
  { id: "estoque", name: "Estoque", points: ["Confira a quantidade e a validade antes de guardar.", "Deixe o mais pesado embaixo e não passe da altura que a loja indicar.", "Não use empilhadeira nem equipamento parecido sem ser habilitado para isso."] },
  { id: "padaria", name: "Padaria", points: ["Lave as mãos e use touca antes de entrar.", "Não toque no pão sem luva ou pegador.", "Não use o forno nem o fatiador sem orientação da loja."] },
  { id: "hortifruti", name: "Hortifrúti", points: ["Separe o que está machucado ou passado antes de repor.", "Não jogue nem aperte: frutas e verduras estragam com o toque.", "Folha ou água no chão faz escorregar. Limpe ou avise na hora."] },
  { id: "pedidos", name: "Pedidos online", points: ["Confira produto, marca, tamanho e quantidade, item por item.", "Olhe a validade e escolha como se fosse para você.", "Faltou um item? Siga a regra da loja para trocar ou avisar o cliente."] },
  { id: "limpeza", name: "Limpeza", points: ["Nunca misture produtos de limpeza. Alguns soltam gás perigoso.", "Leia o rótulo e use as luvas que a loja oferecer.", "Sinalize o piso molhado antes de começar."] },
  { id: "acougue", name: "Açougue", minutes: 5, points: ["Higiene: prenda o cabelo, tire anéis e lave as mãos ao entrar e a cada troca de tarefa.", "Não misture carnes diferentes na mesma tábua ou faca sem lavar antes.", "Carne fica fora do frio só o tempo do preparo.", "Facas: corte sempre para longe do corpo, com a outra mão protegida.", "Faca caindo não se segura. Afaste-se e deixe cair.", "Leve a faca com a ponta para baixo e nunca a deixe dentro da pia.", "Não use serra, moedor nem fatiador. Isso é da equipe da loja."] },
  { id: "embalagem", name: "Embalagem", points: ["Confira se a etiqueta é a do produto certo, com peso e validade.", "Embalagem furada ou mal fechada volta para refazer.", "Ao usar estilete, corte para longe do corpo e recolha a lâmina."] },
  { id: "producao", name: "Produção", points: ["Siga a ordem e as medidas que a loja passar.", "Não ponha a mão em máquina ligada, nem para limpar.", "Prenda o cabelo e não use roupa solta, anéis ou pulseiras perto de máquinas."] },
  { id: "carga", name: "Carga e expedição", points: ["Dobre os joelhos e mantenha a carga perto do corpo.", "Volume pesado demais? Peça ajuda ou use o carrinho.", "Fique longe da traseira do caminhão enquanto ele manobra.", "Confira o destino de cada volume antes de carregar."] },
  { id: "atendimento", name: "Atendimento", points: ["Cumprimente antes de a pessoa perguntar.", "Não sabe a resposta? Leve até quem sabe.", "Em caso de conflito, mantenha a calma e chame a gerência."] },
  { id: "promotor", name: "Promoção de vendas", points: ["Conheça o produto antes de falar dele: preço, uso e validade da oferta.", "Não prometa o que a embalagem ou a loja não garante.", "Ouviu um não? Agradeça e deixe a pessoa seguir."] },
  { id: "inventario", name: "Inventário", points: ["Conte uma área por vez e marque o que já foi contado.", "Anote o que viu, não o que deveria ter.", "Deu diferença? Conte de novo antes de avisar a loja."] },
  { id: "precos", name: "Pesquisa de preços", points: ["Anote o preço, a marca e o tamanho exatos.", "Veja se é oferta e até quando vale.", "Fotografe só onde for permitido e sem mostrar pessoas."] },
  { id: "seguranca", name: "Segurança na loja", points: ["Use calçado fechado e antiderrapante.", "Levante peso dobrando os joelhos, com a coluna reta.", "Viu piso molhado? Sinalize e avise a loja."] },
  { id: "higiene", name: "Higiene de alimentos", minutes: 4, points: ["Prenda o cabelo e tire anéis e pulseiras.", "Lave as mãos ao trocar de tarefa.", "Separe alimentos crus dos prontos."] },
].map((t) => ({ minutes: 3, ...t }));
export default TRAININGS;
/** Como o curso abre a função (`way`; sem ele, no aplicativo). `by`: quem dá, "empresa" ou o Ponto União. `card: false`: a carteira de trabalho não vale no lugar. */
export const MODO = { app: "app", presencial: "presencial", ambos: "ambos" };
export const ehPresencial = (c) => c?.way === MODO.presencial || c?.way === MODO.ambos;
/** Os de agora, para quem precisa do nome ou do modo sem ir ao banco. */
let agora = TRAININGS;
export const aplicarCursos = (lista) => { agora = lista; };
export const cursoDaLista = (id) => agora.find((c) => c.id === id);
/** O que sai na lista e em /v1/config, que é pública: o nome das aulas, sem o texto nem o código dos arquivos. */
export const resumoDoCurso = ({ lessons, ...c }) => ({ ...c, ...(lessons?.length && { lessons: lessons.map(({ id, type, title, seconds }) => ({ id, type, title, ...(seconds && { seconds }) })) }) });
