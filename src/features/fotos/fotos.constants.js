export const FOTO_MB = 20;
/** `foto` é o recorte de 512; os outros são o mesmo recorte menor, a foto inteira e o corte que a pessoa escolheu. */
export const PAPEL = { 512: "foto", 128: "foto128", 64: "foto64", base: "fotoBase", corte: "fotoCorte" };
export const RECORTES = [PAPEL[512], PAPEL[128], PAPEL[64], PAPEL.corte];
export const TODOS = [...RECORTES, PAPEL.base];
/** A tabela de arquivos só conhece contas: a logo leva o id da empresa no papel. */
export const daLogo = (empresaId) => `logo:${empresaId}:`;
