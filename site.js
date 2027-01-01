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

// Toute l'appli : l'ordinateur s'ouvre, son écran s'allume, puis les vrais écrans défilent.
const machine = $("#machine");
const toileMac = $(".m-ouvre");
const legende = $("#legende");
const onglets = $$(".onglets button");
const ecrans = $$(".ecran img");
const surTelephone = matchMedia("(max-width: 48rem)");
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
// Les images de l'ouverture se chargent quand la section approche.
const IMAGES = 26;
let ouverture = [];
const pinceau = toileMac.getContext("2d");
function dessinerMac(n) {
  pinceau.clearRect(0, 0, toileMac.width, toileMac.height);
  pinceau.drawImage(ouverture[n], 0, 0, toileMac.width, toileMac.height);
}
const approche = new IntersectionObserver(
  async ([e]) => {
    if (!e.isIntersecting) return;
    approche.disconnect();
    for (const i of ecrans) i.loading = "eager";
    if (surTelephone.matches || calme() || !pinceau) return;
    try {
      const toutes = await Promise.all(
        Array.from({ length: IMAGES }, async (_, n) => {
          const i = new Image();
          i.src = `img/ouvre/${String(n).padStart(2, "0")}.webp`;
          await i.decode();
          return i;
        }),
      );
      ouverture = toutes;
      if (!machine.classList.contains("ouvert")) dessinerMac(0);
    } catch {}
  },
  { rootMargin: "1600px 0px" },
);
approche.observe(machine);

let defile = 0;
let visite = 0;
async function ouvrir(moi) {
  if (!ouverture.length || calme() || surTelephone.matches) return machine.classList.add("ouvert");
  const debut = performance.now();
  for (let n = 0; n < IMAGES - 1; ) {
    const t = await new Promise(requestAnimationFrame);
    if (moi !== visite) return;
    n = Math.min(IMAGES - 1, Math.max(0, Math.floor(((t - debut) / 1250) * IMAGES)));
    dessinerMac(n);
  }
  machine.classList.add("ouvert");
}
async function visiter() {
  const moi = ++visite;
  await ouvrir(moi);
  if (moi !== visite || calme()) return;
  clearInterval(defile);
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
    machine.classList.add("ouvert");
    montrerEcran(b.dataset.ecran);
    bot.geste("oui", 0.9);
  });
surveiller(machine, 0.5, visiter, () => {
  visite += 1;
  clearInterval(defile);
  machine.classList.remove("ouvert");
  if (ouverture.length) dessinerMac(0);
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

// Les téléphones montent, et les lignes noires couvrent le nom et l'e-mail.
for (const s of ["#telephones", "#recu"]) surveiller($(s), 0.35, () => $(s).classList.add("vu"), () => $(s).classList.remove("vu"));

// Le reste du formulaire n'apparaît que quand on commence à écrire son adresse.
$("#courriel").addEventListener("input", () => $("#inscription").classList.add("commence"));

// Liste d'attente : l'adresse ne part que si le formulaire est branché (voir liste.js).
$("#inscription").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  ev.currentTarget.classList.add("commence");
  const etat = $("#liste-etat");
  const courriel = $("#courriel");
  const dire = (texte, champ) => {
    etat.textContent = fr(texte);
    courriel.toggleAttribute("aria-invalid", champ === courriel);
    champ?.focus({ preventScroll: true });
  };
  courriel.value = courriel.value.trim();
  if (!courriel.validity.valid || !/@[^@]+\.[^@.]{2,}$/.test(courriel.value)) return dire("Vérifie ton e-mail : il ressemble à prenom@exemple.be.", courriel);
  if (!$("#accord").checked) return dire("Coche la case. Si tu as moins de 13 ans, demande d'abord à un parent.", $("#accord"));
  if (ev.target.elements.site.value) return;
  const { envoi, champs } = window.LISTE;
  if (!envoi) return dire("Aperçu : la liste n'est pas encore branchée, rien n'a été envoyé.");
  const bouton = $("button", ev.target);
  bouton.disabled = true;
  try {
    const corps = new URLSearchParams({ [champs.email]: courriel.value, [champs.qui]: ev.target.elements.qui.value });
    await fetch(envoi, { method: "POST", mode: "no-cors", body: corps });
    ev.target.reset();
    dire("C'est noté, merci !");
    bot.geste("joie", 1.6);
  } catch {
    dire("Ça n'est pas parti. Vérifie ta connexion et réessaie.");
  }
  bouton.disabled = false;
});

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
