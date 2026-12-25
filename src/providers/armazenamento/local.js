import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { randomUUID } from "node:crypto";

const UUID = "[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}", INTERROMPIDO = new RegExp(`^${UUID}\\.${UUID}\\.novo$`);
const seExistir = (e) => { if (e.code !== "ENOENT") throw e; return null; };
const semArquivo = (e) => { throw e.code === "ENOENT" ? Object.assign(new Error("não existe"), { code: "sem-arquivo" }) : e; };
export function criarLocal(pasta) {
  const raiz = resolve(pasta), lugar = (id) => join(raiz, id.slice(0, 2), id);
  return {
    async guardar(id, bytes) {
      const destino = lugar(id), novo = `${destino}.${randomUUID()}.novo`;
      await mkdir(dirname(destino), { recursive: true });
      await writeFile(novo, bytes, { mode: 0o600 });
      await rename(novo, destino); // nunca fica pela metade
    },
    ler: (id) => readFile(lugar(id)).catch(semArquivo),
    apagar: (id) => rm(lugar(id), { force: true }),
    /** A API caiu no meio de um envio e o `.novo` ficou. Quem ainda está gravando tem data recente e não é tocado. Devolve quantos apagou. */
    async limparInterrompidos(antesDe) {
      let quantos = 0;
      for (const pasta of await readdir(raiz, { withFileTypes: true }).catch(seExistir) ?? []) {
        if (!pasta.isDirectory() || !/^[0-9a-f]{2}$/.test(pasta.name)) continue;
        for (const nome of await readdir(join(raiz, pasta.name)).catch(seExistir) ?? []) {
          if (!INTERROMPIDO.test(nome)) continue;
          const caminho = join(raiz, pasta.name, nome), dados = await stat(caminho).catch(seExistir);
          if (dados?.isFile() && dados.mtime < antesDe) { await rm(caminho, { force: true }); quantos += 1; }
        }
      }
      return quantos;
    },
  };
}
