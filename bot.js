// Le bot en 3D (modélisé dans blender/robot.py). Une seule toile fixe : il passe d'un
// emplacement « .ancre » à l'autre pendant la visite, et suit la souris du regard.
import * as THREE from "three";

// Rendu « neutre » de Khronos : garde le violet et le blanc francs, sans les griser.
THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace(
  "vec3 CustomToneMapping( vec3 color ) { return color; }",
  `vec3 CustomToneMapping( vec3 color ) {
    color *= toneMappingExposure;
    float x = min( color.r, min( color.g, color.b ) );
    float o = x < 0.08 ? x - 6.25 * x * x : 0.04;
    color -= o;
    float p = max( color.r, max( color.g, color.b ) );
    if ( p < 0.76 ) return color;
    float d = 0.24;
    float n = 1.0 - d * d / ( p + d - 0.76 );
    color *= n / p;
    float g = 1.0 - 1.0 / ( 0.15 * ( p - n ) + 1.0 );
    return mix( color, vec3( n ), g );
  }`,
);

const HAUTEUR = 4.62; // du dessous des semelles au sommet de l'antenne
const BAS = -1.27;
const limite = (v, a, b) => Math.min(b, Math.max(a, v));
const doux = (t) => 1 - (1 - t) ** 4;

// Bras : [vers l'avant, écarté du corps, coude plié, main rentrée], en radians.
const REPOS = [-0.08, 0.1, 0.22, 0];
const POSES = {
  accueil: { humeur: "sourire", g: REPOS, d: REPOS },
  lecture: { humeur: "sourire", g: [-0.7, 0.3, 0.35, 0], d: REPOS, tourne: -0.35 },
  perche: { humeur: "sourire", g: [0.1, 0.75, 0.2, 1.5], d: [0.1, 0.75, 0.2, 1.5], penche: 0.1 },
  bureau: { humeur: "sourire", g: [-0.5, 0.2, 0.8, 0], d: REPOS, tourne: -0.4 },
  corrige: { humeur: "lit", g: [-0.75, 0.1, 0.9, 0], d: REPOS, tourne: -0.3 },
  fin: { humeur: "content", g: REPOS, d: [-0.15, 1.45, 0.1, -1.15], salue: true },
};
const HANCHES = [0.1, 0.95, 0.15, 1.75];
const POINGS = [-1.0, 0.55, 1.35, 0];
const EN_L_AIR = [-0.3, 1.5, 0.1, -1.1];

/** Ressort amorti : il dépasse un peu sa cible puis s'y pose, comme un vrai corps. */
class Ressort {
  constructor(raideur, frein, x = 0) {
    Object.assign(this, { raideur, frein, x, v: 0 });
  }
  vers(but, dt, fige) {
    if (fige) {
      this.x = but;
      this.v = 0;
      return but;
    }
    for (let n = Math.ceil(dt / 0.008), h = dt / n; n > 0; n -= 1) {
      this.v += ((but - this.x) * this.raideur - this.v * this.frein) * h;
      this.x += this.v * h;
    }
    return this.x;
  }
}

function studio(renderer) {
  const s = new THREE.Scene();
  const ciel = new THREE.Mesh(
    new THREE.SphereGeometry(20, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      vertexShader: "varying vec3 p;void main(){p=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
      fragmentShader:
        "varying vec3 p;void main(){vec3 h=vec3(1.25,1.24,1.3),m=vec3(.95,.92,1.1),b=vec3(.42,.32,.86);float y=p.y;gl_FragColor=vec4(y>0.?mix(m,h,smoothstep(0.,.8,y)):mix(m,b,smoothstep(0.,.7,-y)),1.);}",
    }),
  );
  s.add(ciel);
  const panneau = (x, y, z, l, h, force) => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(l, h),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 1, 1).multiplyScalar(force), side: THREE.DoubleSide }),
    );
    m.position.set(x, y, z);
    m.lookAt(0, 0, 0);
    s.add(m);
  };
  panneau(-7, 7.5, 7, 6, 5, 9);
  panneau(9, 3, 5, 2, 7, 5);
  panneau(0, 9, -6, 9, 4, 6);
  const pm = new THREE.PMREMGenerator(renderer);
  const t = pm.fromScene(s, 0.02).texture;
  pm.dispose();
  return t;
}

/** Visage dessiné sur l'écran de la visière. */
const ENCRES = { colere: ["#ff5a4d", "#ff2a2a", "#ffd0b8"], adore: ["#ff9ccf", "#ff5fb0", "#ffe3f2"] };
class Visage {
  constructor() {
    this.c = document.createElement("canvas");
    this.c.width = 960;
    this.c.height = 642;
    this.x = this.c.getContext("2d");
    this.texture = new THREE.CanvasTexture(this.c);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 8;
    this.cle = "";
  }
  dessiner(humeur, rx, ry, ouvert, temps) {
    const vif = humeur === "colere" ? Math.floor(temps * 14) % 4 : 0;
    const cle = [humeur, rx.toFixed(0), ry.toFixed(0), ouvert.toFixed(2), vif].join();
    if (cle === this.cle) return;
    this.cle = cle;
    const { x, c } = this;
    const [corps, halo, coeur] = ENCRES[humeur] ?? ["#57dcff", "#2fb8ff", "#c9f8ff"];
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.fillStyle = "#000";
    x.fillRect(0, 0, c.width, c.height);
    x.setTransform(1.5, 0, 0, 1.5, 0, 0);
    x.translate(320 + rx + (vif % 2) * 3, 196 + ry);
    x.lineCap = x.lineJoin = "round";
    if (humeur === "adore" || humeur === "content") {
      x.fillStyle = humeur === "adore" ? "rgba(255,95,170,.5)" : "rgba(255,120,190,.22)";
      for (const s of [-1, 1]) {
        x.beginPath();
        x.ellipse(s * 178, 62, 34, 19, 0, 0, 7);
        x.fill();
      }
    }
    const oeil = (s) => {
      x.beginPath();
      if (humeur === "content" || humeur === "adore") {
        x.lineWidth = 26;
        x.moveTo(s * 118 - 46, 22);
        x.quadraticCurveTo(s * 118, humeur === "adore" ? -58 : -48, s * 118 + 46, 22);
        x.stroke();
        return;
      }
      if (humeur === "colere") {
        // Paupières en biais : le regard noir.
        x.moveTo(s * 66, 2);
        x.lineTo(s * 168, -46);
        x.quadraticCurveTo(s * 176, 44, s * 116, 48);
        x.quadraticCurveTo(s * 68, 46, s * 66, 2);
        x.fill();
        return;
      }
      if (humeur === "boude") {
        x.rect(s * 118 - 42, -6, 84, 22);
        x.fill();
        return;
      }
      const grand = { lit: 0.72, surpris: 1.2 }[humeur] ?? 1;
      x.ellipse(s * 118, 0, humeur === "surpris" ? 43 : 38, Math.max(5, 52 * grand * ouvert), 0, 0, 7);
      x.fill();
    };
    const bouche = () => {
      x.beginPath();
      x.lineWidth = 18;
      if (humeur === "colere") {
        for (let i = 0; i <= 6; i += 1) x[i ? "lineTo" : "moveTo"](-54 + i * 18, 106 + (i % 2 ? -13 : 9) * (vif > 1 ? 1 : 0.7));
      } else if (humeur === "boude") {
        x.moveTo(-30, 108);
        x.quadraticCurveTo(0, 92, 30, 108);
      } else if (humeur === "pense") {
        x.moveTo(-6, 104);
        x.lineTo(50, 96);
      } else if (humeur === "surpris") {
        x.ellipse(0, 106, 16, 20, 0, 0, 7);
      } else {
        const [l, bas] = { content: [62, 146], adore: [46, 134], lit: [34, 106] }[humeur] ?? [48, 126];
        x.moveTo(-l, 88);
        x.quadraticCurveTo(0, bas, l, 88);
      }
      x.stroke();
    };
    const tout = () => {
      oeil(-1);
      oeil(1);
      bouche();
    };
    x.strokeStyle = x.fillStyle = corps;
    x.shadowColor = halo;
    x.shadowBlur = 60;
    tout();
    x.shadowBlur = 0;
    x.strokeStyle = x.fillStyle = coeur;
    tout();
    // Petit reflet dans l'œil : il a l'air de vraiment regarder.
    if (ouvert > 0.5 && ["sourire", "surpris", "pense"].includes(humeur)) {
      x.fillStyle = "#fff";
      for (const s of [-1, 1]) {
        x.beginPath();
        x.ellipse(s * 118 - 12 + rx * 0.14, -20 + ry * 0.12, 9, 12, 0, 0, 7);
        x.fill();
      }
    }
    this.texture.needsUpdate = true;
  }
}

/** Le nom choisi, gravé sur l'écusson. */
class Ecusson {
  constructor() {
    this.c = document.createElement("canvas");
    this.c.width = 768;
    this.c.height = 343;
    this.texture = new THREE.CanvasTexture(this.c);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 8;
  }
  ecrire(nom) {
    const x = this.c.getContext("2d");
    x.fillStyle = "#5a3ad6";
    x.fillRect(0, 0, 768, 343);
    x.fillStyle = "#fff";
    x.textAlign = "center";
    x.textBaseline = "middle";
    let taille = 190;
    do {
      x.font = `800 ${taille}px Figtree, sans-serif`;
      taille -= 6;
    } while (x.measureText(nom).width > 610 && taille > 50);
    x.fillText(nom, 384, 180);
    this.texture.needsUpdate = true;
  }
}

async function charger() {
  const [index, tampon] = await Promise.all([
    fetch("robot/robot.json").then((r) => r.json()),
    fetch("robot/robot.bin").then((r) => r.arrayBuffer()),
  ]);
  return { index, tampon };
}

const PARENTS = { tete: "corps", brasG: "corps", brasD: "corps", antenne: "tete", avantG: "brasG", avantD: "brasD" };

/**
 * @param calme  renvoie vrai quand le visiteur a arrêté les animations
 * @param dire   reçoit « colere », « boude », « caresse » ou « calme »
 */
export async function creerBot({ calme, dire = () => {} }) {
  const toile = document.createElement("canvas");
  toile.className = "toile";
  toile.setAttribute("aria-hidden", "true");
  const renderer = new THREE.WebGLRenderer({ canvas: toile, alpha: true, antialias: true, powerPreference: "high-performance" });
  renderer.toneMapping = THREE.CustomToneMapping;
  renderer.setClearColor(0, 0);
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.enabled = innerWidth >= 800;
  const { index, tampon } = await charger();

  const scene = new THREE.Scene();
  scene.environment = studio(renderer);
  const contre = new THREE.DirectionalLight(0xb9a6ff, 1.6);
  contre.position.set(4, 3, -5);
  scene.add(contre);
  const camera = new THREE.PerspectiveCamera(20, 1, 1, 200);

  const visage = new Visage();
  const ecusson = new Ecusson();
  const base = (couleur, rugosite, plus) =>
    new THREE.MeshPhysicalMaterial({ color: couleur, roughness: rugosite, clearcoat: 0.7, clearcoatRoughness: 0.06, vertexColors: true, ...plus });
  const mat = {
    coque: base("#fbfaff", 0.28),
    violet: base("#6b4bef", 0.28),
    clair: base("#a892fb", 0.3),
    sombre: base("#2b1a63", 0.5, { clearcoat: 0 }),
    verre: base("#0b0722", 0.08, { clearcoat: 1, envMapIntensity: 0.4, emissive: "#ffffff", emissiveMap: visage.texture, emissiveIntensity: 1 }),
    badge: base("#ffffff", 0.25, { map: ecusson.texture, envMapIntensity: 0.6 }),
    lueur: base("#7c5cfc", 0.15, { emissive: "#7c5cfc", emissiveIntensity: 0.35 }),
    papier: base("#fffaf0", 0.8, { clearcoat: 0 }),
    rouge: base("#f0405c", 0.25),
    orange: base("#f2903f", 0.4, { clearcoat: 0.3 }),
  };
  const teinte = { blanc: new THREE.Color("#fbfaff"), rouge: new THREE.Color("#ff6f63"), lueur: new THREE.Color("#7c5cfc"), alerte: new THREE.Color("#ff2a2a"), rose: new THREE.Color("#ff6fb5") };

  // ---------------------------------------------------------------- montage
  const bot = new THREE.Group();
  const pose = new THREE.Group();
  const decor = new THREE.Group();
  scene.add(pose, decor);
  pose.add(bot);
  const noeuds = {};
  for (const [nom, p] of Object.entries(index.pivots)) {
    const n = (noeuds[nom] = new THREE.Group());
    n.position.set(...p);
    const parent = PARENTS[nom];
    if (parent) {
      n.position.sub(new THREE.Vector3(...index.pivots[parent]));
      noeuds[parent].add(n);
    } else if (nom === "corps") bot.add(n);
    else if (nom === "livres" || nom === "crayon") decor.add(n);
  }
  for (const e of index.pieces) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(new Int16Array(tampon, e.pos, e.sommets * 4), 4), 3, 0, true));
    g.setAttribute("normal", new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(new Int16Array(tampon, e.nor, e.sommets * 4), 4), 3, 0, true));
    // L'ombre de contact calculée dans Blender teinte le blanc de violet plutôt que de gris.
    const ao = new Uint8Array(tampon, e.ao, e.sommets);
    const col = new Float32Array(e.sommets * 3);
    for (let i = 0; i < ao.length; i += 1) {
      const a = (ao[i] / 255) ** 0.8;
      col[i * 3] = 0.3 + 0.7 * a;
      col[i * 3 + 1] = 0.22 + 0.78 * a;
      col[i * 3 + 2] = 0.6 + 0.4 * a;
    }
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    if (e.uv !== undefined) g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(tampon, e.uv, e.sommets * 2), 2));
    g.setIndex(new THREE.BufferAttribute(e.grand ? new Uint32Array(tampon, e.idx, e.indices) : new Uint16Array(tampon, e.idx, e.indices), 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 2);
    const m = new THREE.Mesh(g, mat[e.matiere]);
    m.scale.setScalar(index.rayon);
    m.frustumCulled = false;
    m.castShadow = m.receiveShadow = !["livres", "crayon", "coeur", "nuage"].includes(e.noeud);
    noeuds[e.noeud].add(m);
  }

  // La lumière principale suit le bot, pour que sa tête fasse de l'ombre sur son corps.
  const cle = new THREE.DirectionalLight(0xffffff, 1.5);
  cle.position.set(-3, 5, 6);
  cle.castShadow = true;
  cle.shadow.mapSize.set(1024, 1024);
  cle.shadow.radius = 5;
  pose.add(cle, cle.target);
  cle.target.position.set(0, 0.9, 0);
  let echOmbre = 0;

  // Ombre douce sous les pieds et sous les objets.
  const co = document.createElement("canvas");
  co.width = co.height = 128;
  const cx = co.getContext("2d");
  const deg = cx.createRadialGradient(64, 64, 4, 64, 64, 62);
  deg.addColorStop(0, "rgba(32,16,80,.62)");
  deg.addColorStop(0.55, "rgba(32,16,80,.2)");
  deg.addColorStop(1, "rgba(32,16,80,0)");
  cx.fillStyle = deg;
  cx.fillRect(0, 0, 128, 128);
  const tache = (l, h) => new THREE.Mesh(new THREE.PlaneGeometry(l, h), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(co), transparent: true, depthWrite: false }));
  const ombre = tache(2.7, 0.5);
  ombre.renderOrder = -1;
  pose.add(ombre);
  for (const [x, l] of [[1.62, 1.5], [-1.6, 1.5]]) {
    const o = tache(l, 0.3);
    o.position.set(x, BAS + 0.01, -0.45);
    o.renderOrder = -1;
    decor.add(o);
  }

  // Cœurs et bouffées de vapeur : une petite réserve, réutilisée.
  const reserve = (nom, combien) =>
    Array.from({ length: combien }, () => {
      const o = new THREE.Group();
      for (const m of noeuds[nom].children) {
        const c = m.clone();
        c.material = m.material.clone();
        c.material.transparent = true;
        o.add(c);
      }
      o.visible = false;
      pose.add(o);
      return { o, age: 9, duree: 1 };
    });
  const coeurs = reserve("coeur", 9);
  const nuages = reserve("nuage", 14);
  const lancer = (lot, depuis, vitesse, taille, duree) => {
    const p = lot.find((q) => q.age >= q.duree);
    if (!p) return;
    Object.assign(p, { age: 0, duree, v: vitesse, taille, phase: Math.random() * 6 });
    p.o.position.copy(depuis);
    p.o.rotation.set(0, 0, (Math.random() - 0.5) * 0.5);
  };

  // ---------------------------------------------------------------- état
  const ancres = [...document.querySelectorAll(".ancre")];
  const accueil = ancres[0];
  let active = accueil;
  let L = 1;
  let H = 1;
  let ecart = { x: 0, y: 0, h: 0, t: 1 };
  let dernier = null;
  let humeurForcee = null;
  let regardForce = null;
  let geste = null;
  let temps = 0;
  const souris = { x: 0, y: 0, vue: false, quand: -9 };
  const S = {
    yaw: new Ressort(70, 11.5), pitch: new Ressort(70, 12), roulis: new Ressort(46, 9),
    corps: new Ressort(24, 7.2), penche: new Ressort(40, 9), vol: new Ressort(60, 9),
    antX: new Ressort(210, 5.5), antZ: new Ressort(210, 5.5), ecrase: new Ressort(160, 11),
    g: [0, 1, 2, 3].map(() => new Ressort(75, 11.5)), d: [0, 1, 2, 3].map(() => new Ressort(75, 11.5)),
  };
  const oeil = { x: 0, y: 0 };
  const coup = { x: 0, y: 0, quand: 1 }; // petit coup d'œil quand la souris ne bouge plus
  let prochainClin = 2;
  let clin = -1;
  let entree = -1;
  // Humeurs déclenchées par le visiteur.
  let plaisir = 0;
  let cote = 0;
  let colere = 0;
  let rougeur = 0;
  let finColere = -1;
  let boude = -1;
  let prochainCoeur = 0;
  let prochaineVapeur = 0;
  let dit = "calme";

  function taille() {
    L = document.documentElement.clientWidth;
    H = window.innerHeight;
    renderer.setPixelRatio(Math.min(2, Math.max(L < 800 ? 1 : 1.5, devicePixelRatio || 1)));
    renderer.setSize(L, H, false);
    camera.aspect = L / H;
    camera.position.z = 5 / Math.tan((camera.fov * Math.PI) / 360);
    camera.updateProjectionMatrix();
  }
  addEventListener("resize", taille);
  taille();

  /** Où le doigt ou la souris le touche : « tete », « corps » ou rien. */
  const toucher = (x, y) => {
    if (!dernier) return null;
    const dx = (x - dernier.x) / dernier.h;
    const haut = (dernier.y - y) / dernier.h;
    if (haut > 0.4 && haut < 0.95 && Math.abs(dx) < 0.33) return "tete";
    return haut > 0 && haut <= 0.4 && Math.abs(dx) < 0.27 ? "corps" : null;
  };
  addEventListener(
    "pointermove",
    (e) => {
      const d = Math.hypot(e.clientX - souris.x, e.clientY - souris.y);
      const avant = souris.vue;
      Object.assign(souris, { x: e.clientX, y: e.clientY, vue: true, quand: temps });
      const ou = toucher(e.clientX, e.clientY);
      document.documentElement.classList.toggle("sur-bot", Boolean(ou) && !e.target.closest?.("a,button,input,video"));
      if (ou !== "tete" || !avant || calme() || boude > 0) return;
      plaisir = Math.min(1, plaisir + Math.min(d, 90) / (dernier.h * 2.2));
      cote = limite((e.clientX - dernier.x) / (dernier.h * 0.3), -1, 1);
      if (colere && plaisir > 0.45) {
        colere = 0;
        finColere = -1;
      }
    },
    { passive: true },
  );
  let tap = { quand: -9, x: 0, y: 0 };
  addEventListener("pointerdown", (e) => {
    Object.assign(souris, { x: e.clientX, y: e.clientY, vue: true, quand: temps });
    if (e.target.closest?.("a,button,input,video,label") || !toucher(e.clientX, e.clientY)) return;
    const double = temps - tap.quand < 0.42 && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 50;
    tap = { quand: double ? -9 : temps, x: e.clientX, y: e.clientY };
    if (calme()) return;
    S.ecrase.v -= 1.6;
    S.yaw.v += limite((dernier.x - e.clientX) / dernier.h, -0.3, 0.3) * 9;
    if (!double || boude > 0) return;
    // Un double-clic l'énerve, un deuxième encore plus ; au troisième, il te tourne le dos.
    plaisir = 0;
    geste = null;
    colere += 1;
    finColere = temps + 3.4;
    S.ecrase.v += 4;
    if (colere >= 3) {
      colere = 0;
      boude = temps + 4.2;
    }
  });

  const place = (a) => {
    const b = a.getBoundingClientRect();
    return { x: b.left + b.width / 2, y: b.bottom, h: b.height };
  };
  const v3 = new THREE.Vector3();
  const u = () => 10 / H; // un pixel, en unités du plan z = 0
  const poser = (groupe, p) => {
    const ech = (p.h * u()) / HAUTEUR;
    groupe.scale.setScalar(ech);
    groupe.position.set((p.x - L / 2) * u(), (H / 2 - p.y) * u() - BAS * ech, 0);
    return ech;
  };

  function rendre(t, dt) {
    temps = t;
    const fige = calme();
    // L'emplacement le plus proche du milieu de l'écran gagne ; il y va d'un seul trait.
    let mieux = active;
    let min = Infinity;
    for (const a of ancres) {
      const b = a.getBoundingClientRect();
      if (!b.height) continue;
      const d = Math.abs(b.top + b.height / 2 - H / 2) - (a === active ? H * 0.08 : 0);
      if (d < min) {
        min = d;
        mieux = a;
      }
    }
    if (mieux !== active) {
      const v = place(mieux);
      if (dernier && !fige) ecart = { x: dernier.x - v.x, y: dernier.y - v.y, h: dernier.h - v.h, t: 0 };
      active = mieux;
      humeurForcee = null;
      regardForce = null;
      colere = plaisir = 0;
      boude = -1;
    }
    const P = POSES[active.dataset.pose];
    const but = place(active);
    ecart.t = Math.min(1, ecart.t + dt / 1.05);
    const reste = fige ? 0 : 1 - doux(ecart.t);
    const arc = fige || ecart.t >= 1 ? 0 : Math.sin(Math.PI * ecart.t);
    const pos = { x: but.x + ecart.x * reste, y: but.y + ecart.y * reste - arc * 40, h: but.h + ecart.h * reste };
    const vx = dernier && dt ? (pos.x - dernier.x) / dt : 0;
    dernier = pos;

    const sol = place(accueil);
    decor.visible = sol.y > 0;
    if (!(pos.y > -40 && pos.y - pos.h < H + 40)) {
      if (!decor.visible) renderer.clear();
      pose.visible = false;
      if (!decor.visible) return;
    } else pose.visible = true;
    poser(decor, sol);
    const ech = poser(pose, pos);
    if (renderer.shadowMap.enabled && Math.abs(ech / echOmbre - 1) > 0.02) {
      echOmbre = ech;
      const c = cle.shadow.camera;
      Object.assign(c, { left: -2.6 * ech, right: 2.6 * ech, top: 2.9 * ech, bottom: -2.9 * ech, near: 1 * ech, far: 16 * ech });
      c.updateProjectionMatrix();
      cle.shadow.normalBias = 0.05 * ech;
      cle.shadow.bias = -0.0008;
    }

    // Arrivée sur l'accueil : il monte d'un bond, ses affaires se posent après lui.
    if (entree < 0) entree = t;
    const ent = fige ? 1 : limite((t - entree) / 1.1, 0, 1);
    pose.position.y -= (ent < 1 ? Math.exp(-5.5 * ent) * Math.cos(9 * ent) : 0) * 3.2;
    for (const [nom, retard] of [["livres", 0.55], ["crayon", 0.75]]) {
      const k = fige ? 1 : limite((t - entree - retard) / 0.8, 0, 1);
      noeuds[nom].scale.setScalar(k ? 1 - Math.exp(-6 * k) * Math.cos(10 * k) : 0.0001);
    }

    // ------------------------------------------------------------ humeur
    plaisir = Math.max(0, plaisir - dt * 0.3);
    if (colere && t > finColere) colere = 0;
    const boudeT = boude > 0 ? 1 - (boude - t) / 4.2 : -1;
    if (boude > 0 && t > boude) {
      boude = -1;
      prochainClin = t;
    }
    const fache = colere > 0;
    const adore = !fache && boude < 0 && plaisir > (dit === "caresse" ? 0.08 : 0.22);
    const etat = boude > 0 ? "boude" : fache ? "colere" : adore ? "caresse" : "calme";
    if (etat !== dit) dire((dit = etat));
    rougeur += ((fache ? 0.45 + colere * 0.25 : 0) - rougeur) * (1 - Math.exp(-dt * 5));
    mat.coque.color.lerpColors(teinte.blanc, teinte.rouge, rougeur);
    mat.lueur.color.copy(fache ? teinte.alerte : adore ? teinte.rose : teinte.lueur);
    mat.lueur.emissive.copy(mat.lueur.color);
    mat.lueur.emissiveIntensity = fache ? 0.9 + 0.6 * Math.sin(t * 22) : adore ? 0.8 + 0.3 * Math.sin(t * 7) : 0.35 + 0.15 * Math.sin(t * 2.2);

    // ------------------------------------------------------------ regard
    const teteY = pos.y - pos.h * 0.65;
    const D = Math.max(330, L * 0.34);
    let cible = regardForce?.() ?? null;
    const actif = souris.vue && t - souris.quand < 2.6;
    if (!cible) {
      if (actif) cible = souris;
      else {
        // Plus rien ne bouge : il te regarde, puis jette un œil ailleurs de temps en temps.
        if (t > coup.quand) {
          const versToi = Math.random() < 0.6;
          coup.x = versToi ? 0 : (Math.random() - 0.5) * 1.5;
          coup.y = versToi ? -0.02 : (Math.random() - 0.45) * 0.5;
          coup.quand = t + (versToi ? 1.8 : 0.9) + Math.random() * 1.8;
          if (Math.random() < 0.5) clin = t;
        }
        cible = { x: pos.x + coup.x * D, y: teteY + coup.y * D };
      }
    }
    let ax = fige ? 0 : limite(Math.atan((cible.x - pos.x) / D), -1.05, 1.05);
    let ay = fige ? 0 : limite(Math.atan((cible.y - teteY) / D), -0.6, 0.6);
    if (Math.abs(ax - oeil.x) + Math.abs(ay - oeil.y) > 0.75 && t > prochainClin - 1.6) clin = clin > t - 0.5 ? clin : t;
    // Les yeux partent d'abord, la tête suit, puis le buste.
    const ky = fige ? 1 : 1 - Math.exp(-dt * 17);
    oeil.x += (ax - oeil.x) * ky;
    oeil.y += (ay - oeil.y) * ky;
    let tourneCorps = (P.tourne ?? 0) + ax * 0.34;
    let tourneTete = ax * 0.66;
    let incline = -ax * 0.1 + Math.sin(t * 0.43) * 0.025;
    let baisse = ay * 0.72 + (P.penche ?? 0);
    if (adore) {
      // Il pousse la tête contre ta main.
      incline = -cote * 0.24 + Math.sin(t * 5) * 0.03;
      baisse = -0.08 + Math.sin(t * 2.5) * 0.04;
      tourneTete = cote * 0.25;
      tourneCorps *= 0.4;
    }
    if (boude > 0) {
      const regardEnArriere = boudeT > 0.55 && boudeT < 0.8;
      tourneCorps = boudeT < 0.9 ? 2.65 : 0;
      tourneTete = regardEnArriere ? -0.95 : 0;
      incline = regardEnArriere ? 0.12 : 0;
      baisse = regardEnArriere ? 0 : 0.18;
    }
    const yaw = S.yaw.vers(tourneTete, dt, fige);
    const pitch = S.pitch.vers(baisse, dt, fige);
    const roulis = S.roulis.vers(incline, dt, fige);
    const corps = S.corps.vers(tourneCorps, dt, fige);
    const vol = S.vol.vers(limite(-vx / 2600, -0.42, 0.42), dt, fige);
    const ecrase = S.ecrase.vers(0, dt, fige);

    // ------------------------------------------------------------ gestes
    let { g, d } = P;
    let humeur = humeurForcee ?? P.humeur;
    let hoche = 0;
    let secoue = 0;
    let saut = 0;
    let vib = 0;
    const souffle = fige ? 0 : Math.sin(t * 1.9);
    if (P.salue && !fige) d = [d[0], d[1], d[2], d[3] + Math.sin(t * 7) * 0.38 * (Math.sin(t * 0.9) > -0.2 ? 1 : 0.15)];
    if (active.dataset.pose === "corrige" && !fige && regardForce) g = [g[0], g[1] + Math.cos(t * 7) * 0.06, g[2] + Math.sin(t * 9) * 0.14, g[3] + Math.sin(t * 11) * 0.1];
    if (geste && !fige) {
      const q = (t - geste.debut) / geste.duree;
      if (q >= 1) geste = null;
      else {
        const env = Math.sin(Math.PI * q);
        if (geste.nom === "salut" && env > 0.25) d = [-0.15, 1.45, 0.1, -1.15 + Math.sin(t * 11) * 0.4];
        if (geste.nom === "oui") hoche = Math.sin(q * Math.PI * 4) * 0.2 * env;
        if (geste.nom === "non") secoue = Math.sin(q * Math.PI * 5) * 0.42 * env;
        if (geste.nom === "joie") {
          if (env > 0.2) g = d = EN_L_AIR;
          saut = Math.abs(Math.sin(q * Math.PI * 2)) * 0.45 * (1 - q * 0.4);
          humeur = "content";
        }
      }
    }
    if (adore) {
      humeur = plaisir > 0.4 ? "adore" : "content";
      g = d = [-0.5, 0.15, 1.5, 0.35];
      vib = Math.sin(t * 9) * 0.012;
      if (t > prochainCoeur && plaisir > 0.35) {
        prochainCoeur = t + 0.34;
        v3.set((Math.random() - 0.5) * 1.4, 2.5, 0.5);
        lancer(coeurs, v3, { x: cote * 0.25, y: 0.95 }, 0.7 + Math.random() * 0.6, 1.9);
      }
    }
    if (fache) {
      humeur = "colere";
      const fort = colere > 1;
      g = d = fort ? [POINGS[0] + Math.sin(t * 26) * 0.16, POINGS[1], POINGS[2], 0] : HANCHES;
      vib = Math.sin(t * 52) * (fort ? 0.026 : 0.013);
      saut = Math.max(0, Math.sin(t * (fort ? 15 : 9))) * (fort ? 0.13 : 0.06);
      if (t > prochaineVapeur) {
        prochaineVapeur = t + (fort ? 0.13 : 0.22);
        for (const s of [-1, 1]) {
          v3.set(s * 1.5, 0.95, 0);
          noeuds.tete.localToWorld(v3);
          pose.worldToLocal(v3);
          lancer(nuages, v3, { x: s * (1.3 + Math.random() * 0.5), y: 0.9 + Math.random() * 0.5 }, fort ? 1.25 : 0.9, 0.95);
        }
      }
    }
    if (boude > 0) {
      humeur = "boude";
      g = d = [-0.6, 0.1, 1.7, 0.9];
    }
    const bras = (cote2, buts, signe) => {
      const r = S[cote2].map((q, i) => q.vers(buts[i], dt, fige));
      const traine = limite(S.corps.v * 0.09, -0.35, 0.35);
      const [h, b] = cote2 === "g" ? [noeuds.brasG, noeuds.avantG] : [noeuds.brasD, noeuds.avantD];
      h.rotation.set(r[0] + souffle * 0.012, 0, signe * (r[1] + souffle * 0.025 + Math.abs(vol) * 0.9) - traine);
      b.rotation.set(-r[2] - Math.abs(vol) * 0.5, 0, -signe * r[3] - traine * 0.6);
    };
    bras("g", g, -1);
    bras("d", d, 1);

    bot.position.set(vib + (fige ? 0 : Math.sin(t * 0.7) * 0.018), saut + arc * 0.25, 0);
    bot.rotation.set(0, corps, vol + (fige ? 0 : Math.sin(t * 0.7) * 0.008));
    const e = limite(ecrase + (saut ? 0.02 : 0), -0.12, 0.1);
    bot.scale.set(1 - e * 0.5, 1 + e, 1 - e * 0.5);
    noeuds.corps.scale.set(1 - souffle * 0.004, 1 + souffle * 0.008, 1 - souffle * 0.004);
    noeuds.tete.rotation.order = "YXZ";
    noeuds.tete.rotation.set(pitch + hoche + souffle * 0.012, yaw + secoue, roulis - vol * 0.4);
    // L'antenne est sur ressort : elle fouette quand la tête tourne.
    noeuds.antenne.rotation.set(
      S.antX.vers(limite(-S.pitch.v * 0.16 + S.ecrase.v * 0.05, -0.5, 0.5), dt, fige),
      0,
      S.antZ.vers(limite((S.yaw.v + S.corps.v) * 0.13 - S.roulis.v * 0.16 + vib * 9, -0.6, 0.6), dt, fige),
    );
    ombre.position.set(0, BAS + 0.02, -0.45);
    ombre.material.opacity = limite(1 - (saut + arc) * 1.2, 0, 1);
    ombre.scale.setScalar(1 - saut * 0.5);

    for (const lot of [coeurs, nuages])
      for (const p of lot) {
        if (p.age >= p.duree) {
          p.o.visible = false;
          continue;
        }
        p.age += dt;
        const q = Math.min(1, p.age / p.duree);
        const vapeur = lot === nuages;
        p.o.visible = true;
        p.o.position.x += (p.v.x * (vapeur ? (1 - q) ** 2 : 1) + (vapeur ? 0 : Math.sin(p.phase + p.age * 4) * 0.25)) * dt;
        p.o.position.y += p.v.y * dt;
        p.o.scale.setScalar(p.taille * (vapeur ? 0.35 + q * 1.1 : Math.min(1, q * 5)));
        for (const m of p.o.children) m.material.opacity = vapeur ? (1 - q) * 0.9 : Math.min(1, (1 - q) * 2.5);
      }

    // Clignements, parfois deux de suite.
    if (!fige && t > prochainClin) {
      clin = t;
      prochainClin = t + (Math.random() < 0.18 ? 0.28 : 2.4 + Math.random() * 3.2);
    }
    const c = t - clin;
    const ouvert = fige || c < 0 || c > 0.17 ? 1 : Math.abs(1 - c / 0.085);
    visage.dessiner(humeur, oeil.x * 66, oeil.y * 62, limite(ouvert, 0.08, 1), t);
    renderer.render(scene, camera);
  }

  return {
    toile,
    rendre,
    nommer: (n) => ecusson.ecrire(n),
    geste(nom, duree = 1.2) {
      if (!colere && boude < 0) geste = { nom, duree, debut: temps };
    },
    humeur: (h) => (humeurForcee = h),
    regarder: (f) => (regardForce = f),
    pose: () => active.dataset.pose,
  };
}
