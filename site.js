// Studyflow, page publique : le bot en 3D, son nom, le cours qui devient une fiche, toute l'appli, la copie corrigée.
import Lenis from "./vendor/lenis.mjs";

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
/** Espaces insécables du français, pour ne jamais commencer une ligne par « ? ». */
const fr = (t) => t.replace(/ ([?!:»])/g, "\u00a0$1").replace(/« /g, "«\u00a0");
const racine = document.documentElement;
const calme = () => racine.classList.contains("calme");
const attendre = (ms) => new Promise((ok) => setTimeout(ok, calme() ? 0 : ms));

let nomActuel = "";

// Sans 3D (vieux téléphone, carte graphique bloquée), la page marche avec une image du bot.
let bot = { rendre() {}, nommer() {}, geste() {}, humeur() {}, regarder() {}, pose: () => "" };
(async () => {
  try {
    const { creerBot } = await import("./bot.js");
    const b = await creerBot({ calme, dire: souffler });
    await document.fonts.load("800 100px Figtree").catch(() => {});
    b.nommer(nomActuel || "ton bot");
    document.body.append(b.toile);
    bot = b;
    setTimeout(() => bot.geste("salut", 2.4), 1300);
  } catch (e) {
    console.warn("Bot en 3D indisponible :", e);
    racine.classList.add("sans3d");
  }
})();

// Le mot écrit à côté de lui change avec son humeur.
const souffle = $("#souffle");
const tactile = matchMedia("(pointer: coarse)").matches;
let fautes = 0;
function souffler(etat) {
  const avant = souffle.textContent;
  if (etat === "colere") {
    fautes += 1;
    souffle.textContent = "Il déteste ça !";
  } else if (etat === "boude") souffle.textContent = "Bravo, il boude…";
  else if (etat === "caresse") {
    fautes = 0;
    souffle.textContent = "Il adore ça";
  } else souffle.textContent = fautes ? "Une caresse, et il te pardonne" : tactile ? "Surtout, ne tape pas deux fois" : "Surtout, ne double-clique pas";
  if (souffle.textContent === avant) return;
  souffle.classList.remove("change");
  void souffle.offsetWidth;
  souffle.classList.add("change");
}

// Défilement doux, réglé sur la même horloge que le bot.
const lenis = new Lenis({ lerp: 0.11, anchors: true, respectReducedMotion: false });
let avant = 0;
function image(ms) {
  requestAnimationFrame(image);
  const t = ms / 1000;
  const dt = Math.min(0.05, t - avant);
  avant = t;
  lenis.raf(ms);
  bot.rendre(t, dt);
}
requestAnimationFrame(image);

// Le nom du bot : il s'écrit sur son écusson et partout dans la page. Rien n'est envoyé.
const champ = $("#nom");
const etatNom = $("#nom-etat");
function nommer() {
  const brut = champ.value.replace(/\s+/g, " ").trim();
  nomActuel = brut ? brut[0].toLocaleUpperCase("fr") + brut.slice(1) : "";
  for (const e of $$("[data-nom]")) e.textContent = nomActuel || e.dataset.nom.replace(" ", "\u00a0");
  bot.nommer(nomActuel || "ton bot");
}
let minuterie = 0;
champ.addEventListener("input", () => {
  nommer();
  etatNom.textContent = "";
  bot.humeur(nomActuel ? "surpris" : null);
  clearTimeout(minuterie);
  minuterie = setTimeout(() => {
    bot.humeur(null);
    if (!nomActuel) return;
    bot.geste("joie", 1.5);
    etatNom.textContent = `${nomActuel}, ça lui va bien.`;
  }, 750);
});
$("#nommer").addEventListener("submit", (e) => {
  e.preventDefault();
  champ.blur();
});

/** Appelle entre() quand l'élément est assez visible, sort() dès qu'il n'en reste qu'un bout. */
function surveiller(el, seuil, entre, sort) {
  let dedans = false;
  new IntersectionObserver(
    ([e]) => {
      const part = e.intersectionRect.height / Math.min(e.boundingClientRect.height, innerHeight);
      if (!dedans && part >= seuil) {
        dedans = true;
        entre();
      } else if (dedans && part < 0.28) {
        dedans = false;
        sort();
      }
    },
    { threshold: Array.from({ length: 31 }, (_, i) => i / 30) },
  ).observe(el);
}

// Le cours devient une fiche. Quand on quitte la section, tout repart du cours.
const scene = $("#scene");
const cahier = $(".cahier");
const vues = $$("[data-vue]");
let partie = 0;
function montrer(vue) {
  const fiche = vue === "fiche";
  scene.classList.toggle("fait", fiche);
  $(".vue-cours").inert = fiche;
  $(".vue-fiche").inert = !fiche;
  for (const b of vues) b.setAttribute("aria-pressed", String(b.dataset.vue === vue));
}
async function scanner() {
  const moi = ++partie;
  const debut = performance.now();
  bot.humeur("lit");
  bot.regarder(() => {
    const r = cahier.getBoundingClientRect();
    const t = Math.min(1, (performance.now() - debut) / 1350);
    return { x: r.left + r.width * 0.5, y: r.top + r.height * t };
  });
  montrer("fiche");
  await attendre(1500);
  if (moi !== partie) return;
  bot.regarder(null);
  bot.humeur(null);
  bot.geste("joie", 1.4);
}
function revenir() {
  partie += 1;
  bot.regarder(null);
  bot.humeur(null);
  montrer("cours");
}
montrer("cours");
for (const b of vues)
  b.addEventListener("click", () => {
    if (b.dataset.vue === "cours") revenir();
    else if (!scene.classList.contains("fait")) scanner();
  });
surveiller(
  scene,
  0.5,
  async () => {
    const moi = ++partie;
    await attendre(900);
    if (moi === partie) scanner();
  },
  revenir,
);

// Toute l'appli : la photo s'avance vers l'écran, puis les vrais écrans défilent.
const appli = $("#appli");
const photo = $("#photo");
const vitre = $(".vitre");
const legende = $("#legende");
const onglets = $$(".onglets button");
const ecrans = $$(".ecran img");
/** Cadre la photo : vue large, ou rapprochée sur l'ordinateur. Repères en pixels de la photo. */
function cadrer(pres) {
  const L = vitre.clientWidth;
  const H = vitre.clientHeight;
  const petit = L < 768;
  const large = Math.max(L / 2048, H / 1152);
  const k = pres ? (petit ? Math.max(large, L / 540) : Math.max(large * 1.15, Math.min(L / 1150, H / 640))) : large;
  const [cx, cy] = pres ? (petit ? [1302, 560] : [1215, 655]) : petit ? [1180, 576] : [1024, 640];
  const borne = (c, vue, total) => Math.min(0, Math.max(vue - total * k, vue / 2 - c * k));
  photo.style.transform = `translate(${borne(cx, L, 2048)}px, ${borne(cy, H, 1152)}px) scale(${k})`;
}
function montrerEcran(nom) {
  for (const b of onglets) b.setAttribute("aria-pressed", String(b.dataset.ecran === nom));
  for (const i of ecrans) {
    const la = i.dataset.ecran === nom;
    i.classList.toggle("la", la);
    i.alt = la ? `Écran de Studyflow : ${i.dataset.titre}` : "";
    if (la) legende.textContent = i.dataset.texte;
  }
  const b = onglets.find((o) => o.dataset.ecran === nom);
  b.parentElement.scrollTo({ left: b.offsetLeft - 24, behavior: calme() ? "instant" : "smooth" });
}
let defile = 0;
let visite = 0;
function avancer() {
  appli.classList.add("pres");
  cadrer(true);
}
async function visiter() {
  const moi = ++visite;
  await attendre(1700);
  if (moi !== visite) return;
  avancer();
  for (const i of ecrans) i.loading = "eager";
  clearInterval(defile);
  if (calme()) return;
  legende.setAttribute("aria-live", "off");
  defile = setInterval(() => {
    const ici = onglets.findIndex((b) => b.getAttribute("aria-pressed") === "true");
    montrerEcran(onglets[(ici + 1) % onglets.length].dataset.ecran);
  }, 3600);
}
for (const b of onglets)
  b.addEventListener("click", () => {
    visite += 1;
    clearInterval(defile);
    legende.setAttribute("aria-live", "polite");
    avancer();
    montrerEcran(b.dataset.ecran);
    bot.geste("oui", 0.9);
  });
new ResizeObserver(() => {
  photo.classList.remove("glisse");
  cadrer(appli.classList.contains("pres"));
  requestAnimationFrame(() => photo.classList.add("glisse"));
}).observe(vitre);
surveiller(vitre, 0.6, visiter, () => {
  visite += 1;
  clearInterval(defile);
  appli.classList.remove("pres");
  cadrer(false);
  montrerEcran(onglets[0].dataset.ecran);
});

// La copie se corrige trait après trait quand elle arrive à l'écran.
const copie = $("#copie");
$$(".v, .x, .faux, .entoure, em.main, .remarque, .pts .main", copie).forEach((e, i) => e.style.setProperty("--r", i));
// Dans le titre, les points de la question tombent après ses réponses.
let rang = 0;
for (const q of $$(".q", copie)) {
  for (const e of $$(".v, .x, .faux, .entoure, em.main, .remarque", q)) e.style.setProperty("--r", rang++);
  $(".pts .main", q).style.setProperty("--r", rang++);
}
$("[data-total]", copie).style.setProperty("--r", rang + 2);
const dureeCorrection = (rang + 2) * 160;
let correction = 0;
surveiller(
  copie,
  0.45,
  async () => {
    const moi = ++correction;
    await attendre(500);
    if (moi !== correction) return;
    copie.classList.add("corrigee");
    bot.regarder(() => {
      const r = copie.getBoundingClientRect();
      return { x: r.left + r.width * (0.4 + 0.2 * Math.sin(performance.now() / 260)), y: r.top + r.height * 0.45 };
    });
    await attendre(dureeCorrection);
    if (moi !== correction) return;
    bot.regarder(null);
    bot.humeur("content");
    bot.geste("oui", 1.1);
  },
  () => {
    correction += 1;
    copie.classList.remove("corrigee");
    bot.regarder(null);
    bot.humeur(null);
  },
);

// Partager.
$("#partager").addEventListener("click", async () => {
  const etat = $("#partage-etat");
  const lien = location.href.split("#")[0];
  try {
    if (navigator.share) {
      await navigator.share({ title: document.title, url: lien });
    } else {
      await navigator.clipboard.writeText(lien);
      etat.textContent = "Lien copié. Tu peux le coller où tu veux.";
    }
    bot.geste("joie", 1.5);
  } catch (e) {
    if (e.name !== "AbortError") etat.textContent = `Copie ce lien : ${lien}`;
  }
});

// Arrêter ou remettre les animations.
const boutonCalme = $("#calme");
function reglerCalme(oui) {
  racine.classList.toggle("calme", oui);
  lenis.options.lerp = oui ? 1 : 0.11;
  boutonCalme.textContent = oui ? "Remettre les animations" : "Arrêter les animations";
  try {
    localStorage.setItem("studyflow-calme", oui ? "1" : "0");
  } catch {}
}
boutonCalme.removeAttribute("aria-pressed");
reglerCalme(calme());
boutonCalme.addEventListener("click", () => reglerCalme(!calme()));
