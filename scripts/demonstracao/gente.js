/** Quem aparece na demonstração. Pessoas, lojas e números são inventados; as fotos são do Unsplash, de uso livre. */
const foto = (id) => `https://images.unsplash.com/photo-${id}?w=1000&h=1000&fit=crop&crop=faces&fm=jpg&q=85`;
export const PESSOAS = [
  ["ana.martins", "Ana Martins", "1494790108377-be9c29b29330", "Rua Bento Gonçalves", "1420", "Centro", -29.6836, -51.1306, ["caixa", "reposicao"], "Trabalho com atendimento há seis anos e gosto de caixa movimentado."],
  ["bruno.teixeira", "Bruno Teixeira", "1507003211169-0a1dd7228f2d", "Rua Joaquim Nabuco", "815", "Centro", -29.6871, -51.1329, ["estoque", "carga"], "Tenho curso de empilhadeira e moto própria."],
  ["clara.weber", "Clara Weber", "1438761681033-6461ffad8d80", "Rua Marcílio Dias", "340", "Rio Branco", -29.6902, -51.1287, ["padaria", "atendimento"], "Fui atendente de padaria por três anos."],
  ["diego.ferraz", "Diego Ferraz", "1500648767791-00dcc994a43e", "Rua Gomes Portinho", "77", "Centro", -29.6855, -51.1352, ["caixa", "atendimento"], ""],
  ["elisa.brandt", "Elisa Brandt", "1544005313-94ddf0286df2", "Rua Independência", "560", "Centro", -29.7604, -51.1472, ["hortifruti", "reposicao"], "Disponível de manhã, de segunda a sábado."],
  ["felipe.nogueira", "Felipe Nogueira", "1506794778202-cad84cf45f1d", "Rua São Joaquim", "218", "Centro", -29.7621, -51.1502, ["acougue", "estoque"], "Açougueiro há oito anos."],
  ["gabriela.santos", "Gabriela Santos", "1531123897727-8f129e1688ce", "Avenida Victor Barreto", "1930", "Centro", -29.9172, -51.1827, ["caixa", "limpeza"], "Pontual e organizada."],
  ["helena.rossi", "Helena Rossi", "1524504388940-b1c1722653e1", "Rua Tiradentes", "95", "Centro", -29.9189, -51.1801, ["reposicao", "embalagem"], ""],
  ["ivan.krause", "Ivan Krause", "1539571696357-5a69c17a67c6", "Rua Lima e Silva", "702", "Cidade Baixa", -30.0405, -51.2214, ["reposicao", "limpeza"], "Estudo à noite e trabalho de dia."],
  ["julia.peixoto", "Júlia Peixoto", "1508214751196-bcfd4ca60f91", "Rua da República", "411", "Cidade Baixa", -30.0399, -51.2239, ["padaria", "producao"], "Confeiteira."],
  ["lucas.amaral", "Lucas Amaral", "1522075469751-3a6694fb2f61", "Rua Frederico Mentz", "1212", "Navegantes", -29.9925, -51.1994, ["carga", "estoque"], ""],
  ["marina.lopes", "Marina Lopes", "1534528741775-53994a69daeb", "Rua Casemiro de Abreu", "56", "Vila Rosa", -29.6931, -51.1244, ["caixa", "hortifruti"], "Falo espanhol."],
];
export const LOJAS = [
  { login: "mercado", nome: "Mercado Bom Vale", segmento: "mercado", dono: "Sandra Bauer", foto: "1542838132-92c53300491e", sobre: "Mercado de bairro, aberto todos os dias.", unidades: [["Centro", "Avenida Pedro Adams Filho, 4210, Centro, Novo Hamburgo, RS", -29.6842, -51.1318], ["Rio Branco", "Rua Júlio de Castilhos, 88, Rio Branco, Novo Hamburgo, RS", -29.6911, -51.1275]] },
  { login: "padaria", nome: "Padaria Trigo Dourado", segmento: "padaria", dono: "Otávio Schmitz", foto: "1509440159596-0249088772ff", sobre: "Pão quente o dia inteiro.", unidades: [["Matriz", "Rua Independência, 742, Centro, São Leopoldo, RS", -29.7612, -51.1480]] },
  { login: "atacado", nome: "Atacado Três Rios", segmento: "atacado", dono: "Renata Kuhn", foto: "1604719312566-8912e9227c6a", sobre: "Atacado e varejo para comércio e família.", unidades: [["Canoas", "Avenida Getúlio Vargas, 5100, Centro, Canoas, RS", -29.9181, -51.1812], ["Porto Alegre", "Avenida Farrapos, 2300, Floresta, Porto Alegre, RS", -30.0098, -51.2045]] },
  { login: "hortifruti", nome: "Hortifrúti Colheita", segmento: "mercado", dono: "Marcos Vidal", foto: "1488459716781-31db52582fe9", sobre: "Frutas e verduras frescas.", unidades: [["Cidade Baixa", "Rua José do Patrocínio, 610, Cidade Baixa, Porto Alegre, RS", -30.0410, -51.2222]] },
  { login: "acougue", nome: "Casa de Carnes Pampa", segmento: "loja", dono: "Liana Dornelles", foto: "1607623814075-e51df1bdc82f", sobre: "Cortes especiais e churrasco.", unidades: [["Loja 1", "Rua Marcílio Dias, 1050, Centro, Novo Hamburgo, RS", -29.6889, -51.1300]] },
];
/** Cadastros esperando a equipe. */
export const NOVOS = [["nina.prado", "Nina Prado", "1517841905240-472988babdf9"], ["otto.ramos", "Otto Ramos", "1519085360753-af0119f7cbe7"]];
export const ELOGIOS = ["Chegou no horário e trabalhou muito bem.", "Atenciosa com os clientes. Queremos de volta.", "Organizou o corredor inteiro sozinho.", "Rápido e educado.", ""];
export const DAS_LOJAS = ["Fui bem recebida e tudo estava pronto.", "Equipe simpática.", "Lugar organizado, explicaram o serviço.", ""];
/** Baixa uma vez cada foto. */
export async function baixarFoto(id) {
  const r = await fetch(foto(id), { signal: AbortSignal.timeout(30000) });
  if (!r.ok) throw new Error(`a foto ${id} respondeu ${r.status}`);
  return Buffer.from(await r.arrayBuffer());
}
