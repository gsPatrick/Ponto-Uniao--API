/** As 16 conquistas. As metas são do painel; o nome e o texto acompanham o número. `conta`: de onde vem o que a pessoa já fez. */
const POUCOS = ["", "Uma", "Duas", "Três", "Quatro", "Cinco", "Seis", "Sete", "Oito", "Nove", "Dez"], DEZENAS = { 20: "Vinte", 25: "Vinte e cinco", 30: "Trinta", 50: "Cinquenta", 100: "Cem" };
const escrito = (n, macho) => (macho && n < 3 ? ["", "Um", "Dois"][n] : POUCOS[n] ?? DEZENAS[n] ?? n.toLocaleString("pt-BR"));
const baixo = (s) => s.toLowerCase(), um = (n, a, b) => (n === 1 ? a : b);

/** meta: de que regra vem, para guardar quem já ganhou. Sem ela, a conquista não muda pelo painel. */
export function metas(r, funcoes) {
  const de = (group, name, text, max, conta, meta) => ({ group, name, text, max, conta, meta });
  return [
    ...r.META_MISSOES.map((n, i) => de("Missões", n === 1 ? "Primeira missão" : DEZENAS[n] ?? `${escrito(n)} missões`, `${escrito(n)} ${um(n, "missão cumprida", "missões cumpridas")}`, n, "feitas", `missoes-${i + 1}`)),
    de("Missões", "Faz de tudo", `Missões em ${baixo(escrito(r.META_FUNCOES))} ${um(r.META_FUNCOES, "função", "funções diferentes")}`, r.META_FUNCOES, "funcoesFeitas", "funcoes"),
    de("Missões", `${escrito(r.META_PIX, true)} Pix`, `${escrito(r.META_PIX, true)} ${um(r.META_PIX, "repasse recebido", "repasses recebidos")}`, r.META_PIX, "pixRecebidos", "pix"),
    de("Reputação", "Presença certa", "Nenhuma falta", 1),
    de("Reputação", "Muito bem avaliado", `Nota ${r.META_NOTA.toLocaleString("pt-BR")} ou mais`, 1, "nota", "nota"),
    ...r.META_CINCO.map((n, i) => de("Reputação", um(n, "Primeira nota cinco", `${escrito(n)} vezes cinco`), `${escrito(n)} ${um(n, "avaliação", "avaliações")} com cinco estrelas`, n, "cincoEstrelas", `cinco-${i + 1}`)),
    ...r.META_CURSOS.map((n, i) => de("Aprendizado", i ? "Sempre aprendendo" : "Primeiro curso", `${escrito(n, true)} ${um(n, "curso concluído", "cursos concluídos")}`, n, "cursos", `cursos-${i + 1}`)),
    de("Aprendizado", "Portas abertas", "Todas as funções liberadas", funcoes),
    de("Perfil", "Rosto conhecido", "Foto de perfil no lugar", 1),
    de("Perfil", "Boa apresentação", "Contou quem é e onde já trabalhou", 1),
  ];
}
