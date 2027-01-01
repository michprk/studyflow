# Studyflow, page publique

Site statique, sans framework.

- Le texte est dans `src/page.html`. Fabriquer `index.html` : `node build.mjs`
- Regarder sur ce PC : `node servir.mjs 4320`, puis http://localhost:4320
- Le bot : modélisé par `blender/robot.py`, qui écrit `robot/` ; `bot.js` l'anime et le place
  sur les éléments `.ancre` de la page. Sans 3D, `img/robot.webp` le remplace.
- `vendor/` : three.js 0.160.1 et Lenis 1.3.26 (licence MIT).
