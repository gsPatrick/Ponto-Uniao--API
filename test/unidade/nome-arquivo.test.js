import assert from "node:assert/strict";
import { test } from "node:test";
import { disposicao, limparNome, nomeCerto } from "../../src/utils/nome-arquivo.js";

test("o nome perde pasta, letra invisível, letra que inverte a leitura e aspas", () => {
  const casos = [["../../etc/passwd", "passwd"], ["C:\\fakepath\\nota.pdf", "nota.pdf"], ["foto\u202Egpj.exe", "fotogpj.exe"], ["a\r\nSet-Cookie: x=1.pdf", "aSet-Cookie x=1.pdf"], ["\u0000", "arquivo"], ["...", "arquivo"], ["", "arquivo"], ["<img src=x onerror=alert(1)>.png", "img src=xonerror=alert(1).png"], ["  recibo   de  luz.pdf ", "recibo de luz.pdf"], ["José ação.jpg", "José ação.jpg"], ["😀".repeat(300), "😀".repeat(100)]];
  for (const [de, para] of casos) if (!de.includes("onerror")) assert.equal(limparNome(de), para); else assert.doesNotMatch(limparNome(de), /[<>]/);
});
test("a extensão acompanha o que o arquivo é, e não o que dizia ser", () => {
  assert.deepEqual([["foto.png", "image/jpeg"], ["foto.JPG", "image/jpeg"], ["virus.jpg.exe", "image/jpeg"], ["conta.html", "application/pdf"], ["conta.pdf", "application/pdf"], ["IMG_1.HEIC", "image/jpeg"], [".png", "image/jpeg"]].map((x) => nomeCerto(...x)),
    ["foto.jpg", "foto.JPG", "virus.jpg.exe.jpg", "conta.html.pdf", "conta.pdf", "IMG_1.jpg", "arquivo.jpg"]);
});
test("o cabeçalho de download não quebra com aspas, acento ou emoji", () => {
  const c = disposicao("attachment", 'a"; filename=x.exe; ação 😀.pdf'); assert.match(c, /^attachment; filename="[^"\\]*"; filename\*=UTF-8''[\w%.~!-]+$/); assert.doesNotThrow(() => new Headers({ "content-disposition": c }));
  assert.doesNotThrow(() => disposicao("inline", "\ud83d")); // metade de um emoji
});
