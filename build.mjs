// Fabrique index.html, confidentialite.html et la position de l'écran : node build.mjs
import { readFile, writeFile } from "node:fs/promises";
const lire = (f) => readFile(new URL(f, import.meta.url), "utf8");
const ecrire = (f, t) => writeFile(new URL(f, import.meta.url), t);

for (const [source, sortie] of [["./src/page.html", "./index.html"], ["./src/confidentialite.html", "./confidentialite.html"]]) {
  // Une coche reste collée à la ponctuation qui la suit.
  const html = (await lire(source)).replace(/(<b class="[vx]"><\/b>)([,.])/g, '<span class="nb">$1$2</span>');
  // Espaces insécables du français, seulement dans le texte (jamais dans les balises).
  const fini = html.replace(/>[^<]+</g, (t) => t.replace(/\s+([?!:;»€])/g, "&nbsp;$1").replace(/«\s+/g, "«&nbsp;"));
  await ecrire(sortie, fini);
  console.log(`${sortie} : ${fini.length} caractères`);
}

// Écran du portable : 1280 x 800 pixels posés sur ses quatre coins dans img/bureau.webp.
const COINS = [[1084, 432], [1561, 435], [1532, 765], [1043, 730]]; // haut gauche, haut droit, bas droit, bas gauche
const [L, H] = [1280, 800];
const A = [];
const B = [];
[[0, 0], [L, 0], [L, H], [0, H]].forEach(([x, y], i) => {
  const [u, v] = COINS[i];
  A.push([x, y, 1, 0, 0, 0, -u * x, -u * y], [0, 0, 0, x, y, 1, -v * x, -v * y]);
  B.push(u, v);
});
for (let i = 0; i < 8; i += 1) {
  let p = i;
  for (let k = i; k < 8; k += 1) if (Math.abs(A[k][i]) > Math.abs(A[p][i])) p = k;
  [A[i], A[p], B[i], B[p]] = [A[p], A[i], B[p], B[i]];
  for (let k = 0; k < 8; k += 1) {
    if (k === i) continue;
    const f = A[k][i] / A[i][i];
    for (let q = i; q < 8; q += 1) A[k][q] -= f * A[i][q];
    B[k] -= f * B[i];
  }
}
const [a, b, c, d, e, f, g, h] = B.map((x, i) => x / A[i][i]);
const matrice = `matrix3d(${[a, d, 0, g, b, e, 0, h, 0, 0, 1, 0, c, f, 0, 1].map((n) => +n.toFixed(8)).join(", ")})`;
const css = await lire("./style.css");
await ecrire("./style.css", css.replace(/transform: (\{\{ecran\}\}|matrix3d\([^)]*\));/, `transform: ${matrice};`));
