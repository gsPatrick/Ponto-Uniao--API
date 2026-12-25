/** As 16 conquistas (WorkerProfile/badges.js) e as duas que liberam missões (lib/rules.js). */
const c = (group, name, text, max = 1) => ({ group, name, text, max });
export const GRUPOS = ["Missões", "Reputação", "Aprendizado", "Perfil"];
export const conquistas = (funcoes) => [
  c("Missões", "Primeira missão", "Uma missão cumprida"), c("Missões", "Dez missões", "Dez missões cumpridas", 10), c("Missões", "Vinte e cinco", "Vinte e cinco missões cumpridas", 25),
  c("Missões", "Cinquenta", "Cinquenta missões cumpridas", 50), c("Missões", "Cem", "Cem missões cumpridas", 100), c("Missões", "Faz de tudo", "Missões em três funções diferentes", 3), c("Missões", "Cinco Pix", "Cinco repasses recebidos", 5),
  c("Reputação", "Presença certa", "Nenhuma falta"), c("Reputação", "Muito bem avaliado", "Nota 4,8 ou mais"), c("Reputação", "Dez vezes cinco", "Dez avaliações com cinco estrelas", 10), c("Reputação", "Trinta vezes cinco", "Trinta avaliações com cinco estrelas", 30),
  c("Aprendizado", "Primeiro curso", "Um curso concluído"), c("Aprendizado", "Sempre aprendendo", "Três cursos concluídos", 3), c("Aprendizado", "Portas abertas", "Todas as funções liberadas", funcoes),
  c("Perfil", "Rosto conhecido", "Foto de perfil no lugar"), c("Perfil", "Boa apresentação", "Contou quem é e onde já trabalhou"),
];
export const SELOS = [
  { id: "confianca", name: "Confiança", text: "Nota 4,5 ou mais e 10 missões feitas" },
  { id: "pontual", name: "Pontual", text: "95% de presença e 5 missões feitas" },
];
