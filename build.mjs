// Fabrique index.html et confidentialite.html : node build.mjs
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
