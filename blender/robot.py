# Le bot de Studyflow, modélisé dans Blender puis exporté pour la page (robot.bin + robot.json).
# blender --background --python robot.py
import bpy, bmesh, json, math, os, struct, sys, traceback
from mathutils import Vector
from mathutils.bvhtree import BVHTree

ICI = os.path.dirname(os.path.abspath(__file__))
SORTIE = os.path.join(ICI, "..", "robot")
os.makedirs(SORTIE, exist_ok=True)
JOURNAL = open(os.path.join(ICI, "journal.txt"), "w", encoding="utf8")
def dire(*a):
    print(*a); JOURNAL.write(" ".join(map(str, a)) + "\n"); JOURNAL.flush()

COULEURS = {"coque": (.86, .83, .97), "violet": (.25, .12, .80), "clair": (.50, .38, .95),
            "verre": (.012, .008, .045), "badge": (.17, .07, .72), "sombre": (.055, .03, .16),
            "lueur": (.25, .12, .80), "papier": (.95, .92, .84), "rouge": (.85, .08, .12), "orange": (.95, .45, .08)}
RUGOSITE = {"coque": .22, "violet": .28, "clair": .3, "verre": .06, "badge": .2, "sombre": .5, "lueur": .2, "papier": .7, "rouge": .25, "orange": .4}

def materiau(nom):
    m = bpy.data.materials.get(nom) or bpy.data.materials.new(nom)
    m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    b.inputs["Base Color"].default_value = (*COULEURS[nom], 1)
    b.inputs["Roughness"].default_value = RUGOSITE[nom]
    b.inputs["Coat Weight"].default_value = .6 if nom != "sombre" else 0
    b.inputs["Coat Roughness"].default_value = .05
    return m

PIECES = []  # (objet, noeud, matière)
def objet(nom, verts, faces, noeud, mat, uv=None):
    me = bpy.data.meshes.new(nom)
    me.from_pydata([tuple(v) for v in verts], [], faces)
    bm = bmesh.new(); bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me); bm.free()
    for p in me.polygons: p.use_smooth = True
    me.materials.append(materiau(mat))
    o = bpy.data.objects.new(nom, me); bpy.context.collection.objects.link(o)
    PIECES.append((o, noeud, mat, uv))
    return o

def spow(x, p): return math.copysign(abs(x) ** p, x)

def blob(nom, c, r, n, noeud, mat, div=26, forme=None):
    """Volume arrondi entre la sphère et le cube, sans pôle (cube gonflé)."""
    V, F = [], []
    for axe in range(3):
        for s in (-1, 1):
            base = len(V)
            for i in range(div + 1):
                for j in range(div + 1):
                    u, w = math.tan((i / div - .5) * math.pi / 2), math.tan((j / div - .5) * math.pi / 2)
                    d = [0, 0, 0]; d[axe] = s; d[(axe + 1) % 3] = u; d[(axe + 2) % 3] = w
                    k = sum(abs(d[q] / r[q]) ** n for q in range(3)) ** (-1 / n)
                    p = Vector([d[q] * k for q in range(3)])
                    if forme: p = forme(p)
                    V.append(p + Vector(c))
            for i in range(div):
                for j in range(div):
                    a = base + i * (div + 1) + j
                    F.append((a, a + 1, a + div + 2, a + div + 1))
    return objet(nom, V, F, noeud, mat)

def tour(nom, profil, origine, axe, noeud, mat, seg=56):
    """Pièce tournée : profil = [(rayon, hauteur)], autour de l'axe donné."""
    axe = Vector(axe).normalized()
    a = axe.orthogonal().normalized(); b = axe.cross(a)
    V, F = [], []
    for (r, h) in profil:
        for k in range(seg):
            t = 2 * math.pi * k / seg
            V.append(Vector(origine) + axe * h + (a * math.cos(t) + b * math.sin(t)) * max(r, 1e-6))
    for i in range(len(profil) - 1):
        for k in range(seg):
            k2 = (k + 1) % seg
            F.append((i * seg + k, i * seg + k2, (i + 1) * seg + k2, (i + 1) * seg + k))
    return objet(nom, V, F, noeud, mat)

def arrondi(pts, rayon=.03, pas=5):
    """Adoucit les angles d'un profil de tournage."""
    out = [pts[0]]
    for i in range(1, len(pts) - 1):
        p, a, b = Vector(pts[i]), Vector(pts[i - 1]), Vector(pts[i + 1])
        ra, rb = min(rayon, (a - p).length * .45), min(rayon, (b - p).length * .45)
        s, e = p + (a - p).normalized() * ra, p + (b - p).normalized() * rb
        for k in range(pas + 1):
            t = k / pas
            out.append(tuple(s * (1 - t) ** 2 + p * 2 * t * (1 - t) + e * t * t))
    return out + [pts[-1]]

def tube(nom, pts, rayons, noeud, mat, seg=28, ferme=False, bouts=True):
    pts = [Vector(p) for p in pts]; n = len(pts); V, F = [], []
    N = None
    for i, p in enumerate(pts):
        T = ((pts[(i + 1) % n] - pts[i - 1]) if ferme or 0 < i < n - 1 else (pts[1] - pts[0] if i == 0 else pts[-1] - pts[-2])).normalized()
        N = (T.orthogonal() if N is None else N - T * N.dot(T)).normalized()
        B = T.cross(N); r = rayons(i / (n - 1)) if callable(rayons) else rayons
        for k in range(seg):
            t = 2 * math.pi * k / seg
            V.append(p + (N * math.cos(t) + B * math.sin(t)) * r)
    for i in range(n if ferme else n - 1):
        for k in range(seg):
            k2 = (k + 1) % seg; j = (i + 1) % n
            F.append((i * seg + k, i * seg + k2, j * seg + k2, j * seg + k))
    if bouts and not ferme:
        F += [tuple(reversed(range(seg))), tuple(range((n - 1) * seg, n * seg))]
    return objet(nom, V, F, noeud, mat)

def doigt(nom, pts, r, noeud, mat="coque"):
    """Capsule courbe : les bouts se ferment en rond."""
    def ray(t):
        k = min(t, 1 - t) / .2
        return r * (math.sqrt(max(0, 1 - (1 - min(1, k)) ** 2)) * .97 + .03)
    return tube(nom, pts, ray, noeud, mat, seg=18)

def ruban(nom, pts, normales, larg, ep, noeud, mat, seg=20):
    """Sangle plate aux bords ronds, posée le long d'une surface."""
    V, F = [], []; n = len(pts)
    for i, p in enumerate(pts):
        T = (pts[min(i + 1, n - 1)] - pts[max(i - 1, 0)]).normalized()
        N = (normales[i] - T * normales[i].dot(T)).normalized(); B = T.cross(N)
        for k in range(seg):
            t = 2 * math.pi * k / seg
            V.append(p + B * larg * spow(math.cos(t), .6) + N * ep * spow(math.sin(t), .8))
    for i in range(n - 1):
        for k in range(seg):
            k2 = (k + 1) % seg; F.append((i * seg + k, i * seg + k2, (i + 1) * seg + k2, (i + 1) * seg + k))
    return objet(nom, V, F, noeud, mat)

def lisser(pts, n):
    """Courbe douce (Catmull-Rom) passant par les points."""
    P = [Vector(p) for p in pts]; P = [P[0] * 2 - P[1]] + P + [P[-1] * 2 - P[-2]]; out = []
    for i in range(1, len(P) - 2):
        for k in range(n):
            t = k / n; a, b, c, d = P[i - 1:i + 3]
            out.append((b * 2 + (c - a) * t + (a * 2 - b * 5 + c * 4 - d) * t * t + (b * 3 - a - c * 3 + d) * t ** 3) / 2)
    return out + [P[-2]]

def courbe(a, b, c, d, n=22):
    a, b, c, d = map(Vector, (a, b, c, d))
    return [a * (1 - t) ** 3 + b * 3 * t * (1 - t) ** 2 + c * 3 * t * t * (1 - t) + d * t ** 3 for t in [i / n for i in range(n + 1)]]

def arbre(o):
    bm = bmesh.new(); bm.from_mesh(o.data); t = BVHTree.FromBMesh(bm); bm.free(); return t

def plaque(nom, support, cx, cz, W, H, e, epais, noeud, mat, anneaux=22, seg=112):
    """Écusson bombé posé sur la face avant d'un volume, avec des coordonnées planes pour l'image."""
    t = arbre(support); V, F = [], []
    def point(rho, th, h):
        x = cx + W * rho * spow(math.cos(th), 2 / e); z = cz + H * rho * spow(math.sin(th), 2 / e)
        p, nn, *_ = t.ray_cast(Vector((x, -6, z)), Vector((0, 1, 0)))
        return p + (nn if nn.y < 0 else -nn) * h
    V.append(point(0, 0, epais))
    for i in range(1, anneaux + 1):
        rho = math.sin(i / anneaux * math.pi / 2)
        for k in range(seg):
            V.append(point(rho, 2 * math.pi * k / seg, epais * (1 - rho ** 8) - .012 * rho ** 8))
    for k in range(seg): F.append((0, 1 + k, 1 + (k + 1) % seg))
    for i in range(anneaux - 1):
        for k in range(seg):
            a, b = 1 + i * seg, 1 + (i + 1) * seg; k2 = (k + 1) % seg
            F.append((a + k, b + k, b + k2, a + k2))
    bord = [point(1, 2 * math.pi * k / seg, .004) for k in range(seg)]
    return objet(nom, V, F, noeud, mat, uv=(cx - W, cz - H, 2 * W, 2 * H)), bord

try:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    TZ = 1.72  # centre de la tête
    PIVOTS = {"corps": (0, 0, 0), "tete": (0, .02, .86), "brasG": (-.80, .02, .52), "brasD": (.80, .02, .52),
              "antenne": (0, 0, TZ + 1.09), "avantG": (-1.115, 0, .17), "avantD": (1.115, 0, .17),
              "livres": (1.62, .1, -1.27), "crayon": (-1.62, -.1, -1.27), "coeur": (0, 0, 0), "nuage": (0, 0, 0)}

    # Tête : casque large, visière de verre, oreilles tournées, antenne.
    tete = blob("casque", (0, 0, TZ), (1.30, 1.10, 1.07), 2.45, "tete", "coque", div=34)
    vis, bord = plaque("visiere", tete, 0, TZ - .04, 1.0, .67, 3.3, .055, "tete", "verre")
    tube("cadre", bord, .042, "tete", "clair", seg=16, ferme=True)
    joint = []
    for k in range(120):  # joint fin à l'arrière du casque
        t = 2 * math.pi * k / 120
        p, nn, *_ = arbre(tete).ray_cast(Vector((0, .34, TZ)) + Vector((math.cos(t) * 4, 0, math.sin(t) * 4)), Vector((-math.cos(t), 0, -math.sin(t)))) if k == 0 else (None, None)
        break
    T = arbre(tete)
    for k in range(120):
        t = 2 * math.pi * k / 120
        d = Vector((math.cos(t), 0, math.sin(t)))
        p, nn, *_ = T.ray_cast(Vector((0, .36, TZ)) + d * 4, -d)
        joint.append(p + nn * .001)
    tube("joint", joint, .011, "tete", "clair", seg=8, ferme=True)
    for s, n in ((-1, "G"), (1, "D")):
        o = (s * 1.17, 0, TZ - .02); ax = (s, 0, 0)
        tour("oreille" + n, arrondi([(0, .0), (.40, .0), (.40, .17), (.33, .27), (.24, .27), (.22, .20), (0, .20)], .05), o, ax, "tete", "clair")
        prof_hp = [(0, .262), (.045, .262), (.05, .25), (.07, .25), (.075, .264), (.105, .264), (.11, .25), (.13, .25), (.135, .262), (.17, .255), (.185, .22), (.185, .17), (0, .17)]
        tour("pastille" + n, arrondi(prof_hp, .012, 3), o, ax, "tete", "coque")
        tour("bague" + n, arrondi([(.19, .19), (.235, .19), (.235, .215), (.19, .215)], .01, 3), o, ax, "tete", "sombre")
        for k in range(4):  # vis de l'écouteur
            t = math.pi / 4 + k * math.pi / 2
            tour(f"vis{n}{k}", arrondi([(0, 0), (.022, 0), (.022, .012), (0, .016)], .006, 2), (s * 1.17 + s * .262, .285 * math.cos(t), TZ - .02 + .285 * math.sin(t)), ax, "tete", "violet", seg=14)
    h = TZ + 1.05
    tour("embase", arrondi([(0, 0), (.20, 0), (.17, .07), (.07, .11), (0, .11)], .03), (0, 0, h - .03), (0, 0, 1), "tete", "clair")
    spires = [Vector((.062 * math.cos(t), .062 * math.sin(t), h + .05 + .15 * t / (2 * math.pi * 4))) for t in [k / 120 * 2 * math.pi * 4 for k in range(121)]]
    tube("ressort", spires, .017, "antenne", "clair", seg=10)
    tour("tige", arrondi([(0, .18), (.062, .18), (.062, .215), (.032, .225), (.026, .40), (0, .40)], .01, 3), (0, 0, h), (0, 0, 1), "antenne", "coque", seg=24)
    blob("boule", (0, 0, h + .50), (.145,) * 3, 2, "antenne", "lueur", div=14)
    tube("anneau", [Vector((.15 * math.cos(t), .15 * math.sin(t), h + .50)) for t in [2 * math.pi * k / 48 for k in range(48)]], .018, "antenne", "clair", seg=10, ferme=True)

    # Petites ouïes sous la visière.
    for k in (-1, 0, 1):
        p, nn, *_ = T.ray_cast(Vector((k * .12, -6, TZ - .86)), Vector((0, 1, 0)))
        doigt(f"ouie{k}", [p + Vector((-.038, 0, 0)) + nn * .0, p + Vector((-.012, 0, 0)), p + Vector((.012, 0, 0)), p + Vector((.038, 0, 0))], .015, "tete", "sombre")

    # Cou à soufflet, corps en œuf, écusson.
    prof = [(0, .60)]
    for i in range(4): prof += [(.33, .61 + i * .07), (.385, .645 + i * .07)]
    tour("cou", arrondi(prof + [(.33, .90), (0, .90)], .02), (0, .02, 0), (0, 0, 1), "corps", "sombre")
    def oeuf(p):
        k = 1 - .17 * (p.z / .88) - .05 * (p.z / .88) ** 2
        return Vector((p.x * k, p.y * k, p.z))
    corps = blob("torse", (0, 0, 0), (.88, .74, .88), 2.3, "corps", "coque", div=28, forme=oeuf)
    tour("col", arrondi([(.30, .70), (.47, .69), (.49, .76), (.40, .80), (.30, .80)], .03), (0, .01, 0), (0, 0, 1), "corps", "clair")
    b, bordb = plaque("ecusson", corps, 0, .12, .47, .21, 3.6, .035, "corps", "badge", anneaux=14, seg=80)
    tube("cadre-ecusson", bordb, .018, "corps", "clair", seg=12, ferme=True)
    Tc = arbre(corps); ceinture = []
    for k in range(110):
        t = 2 * math.pi * k / 110; d = Vector((math.cos(t), math.sin(t), 0))
        p, nn, *_ = Tc.ray_cast(Vector((0, 0, -.42)) + d * 4, -d); ceinture.append(p + nn * .001)
    tube("ceinture", ceinture, .011, "corps", "clair", seg=8, ferme=True)

    for a, c in ((-1, -1), (-1, 1), (1, -1), (1, 1)):
        p, nn, *_ = Tc.ray_cast(Vector((a * .40, -6, .12 + c * .135)), Vector((0, 1, 0)))
        tour(f"rivet{a}{c}", arrondi([(0, .02), (.018, .02), (.018, .042), (0, .046)], .006, 2), p, nn, "corps", "coque", seg=14)
    p, nn, *_ = Tc.ray_cast(Vector((0, -6, -.27)), Vector((0, 1, 0)))
    tour("bouton", arrondi([(0, -.02), (.075, -.02), (.075, .022), (.055, .03), (.05, .018), (0, .024)], .01, 3), p, nn, "corps", "clair", seg=40)
    tour("voyant", arrondi([(0, 0), (.034, 0), (.034, .034), (0, .04)], .012, 3), p, nn, "corps", "lueur", seg=28)

    # Le cartable : sac, poche, rabat, fermeture, et deux sangles qui passent devant.
    blob("sac", (0, .93, .04), (.60, .30, .66), 3.4, "corps", "violet", div=18)
    blob("poche", (0, 1.19, -.20), (.44, .13, .28), 3.6, "corps", "clair", div=14)
    blob("rabat", (0, .97, .46), (.615, .30, .25), 3.2, "corps", "clair", div=16)
    tube("fermeture", lisser([(-.36, 1.318, -.06), (0, 1.327, -.05), (.36, 1.318, -.06)], 14), .014, "corps", "coque", seg=10)
    doigt("tirette", courbe((.30, 1.335, -.06), (.31, 1.345, -.1), (.31, 1.345, -.14), (.31, 1.34, -.18), 10), .02, "corps", "coque")
    tube("poignee", lisser([(-.13, .86, .66), (-.10, .86, .80), (.10, .86, .80), (.13, .86, .66)], 12), .032, "corps", "violet", seg=12)
    for s, n in ((-1, "G"), (1, "D")):
        P_, N_ = [], []
        for x, z in [(p.x, p.z) for p in lisser([(.47, 0, .60), (.535, 0, .46), (.57, 0, .25), (.60, 0, .02), (.655, 0, -.20), (.74, 0, -.36)], 12)]:
            p, nn, *_ = Tc.ray_cast(Vector((s * x, -6, z)), Vector((0, 1, 0)))
            if p: P_.append(p + nn * .016); N_.append(nn)
        haut = [Vector((s * .47, y, z)) for y, z in ((.62, .58), (.40, .69), (.15, .735), (-.08, .72), (-.24, .665))]
        haut = [q for q in haut]
        arr = lisser(haut + [P_[0]], 8)[:-1]
        ruban("sangle" + n, arr + P_, [Vector((0, (q.y) * .6, .8)).normalized() for q in arr] + N_, .062, .026, "corps", "violet")
        m = len(P_) // 2 + 6
        ruban("boucle" + n, [P_[k] + N_[k] * .012 for k in range(m, m + 7)], N_[m:m + 7], .078, .03, "corps", "clair")

    # Jambes à soufflet et baskets : languette, lacets, embout et semelle à liseré.
    for s, n in ((-1, "G"), (1, "D")):
        x = s * .36
        pj = [(0, -.62)]
        for i in range(4): pj += [(.19, -.64 - i * .08), (.222, -.68 - i * .08)]
        tour("jambe" + n, arrondi(pj + [(.19, -.98), (0, -.98)], .02, 3), (x, .02, 0), (0, 0, 1), "corps", "sombre", seg=36)
        tour("cheville" + n, arrondi([(.17, -.99), (.245, -.99), (.25, -.935), (.215, -.915), (.17, -.915)], .02, 3), (x, .01, 0), (0, 0, 1), "corps", "clair", seg=36)
        def pied(p): return Vector((p.x * (1 - .12 * p.y / .4), p.y, p.z if p.z > -.1 else -.1 + (p.z + .1) * .25))
        f = blob("pied" + n, (x, -.12, -1.09), (.28, .42, .22), 2.5, "corps", "coque", div=18, forme=pied)
        def bout(p): return Vector((p.x * (1 - .12 * p.y / .4), p.y * 1, p.z if p.z > -.05 else -.05 + (p.z + .05) * .3))
        blob("embout" + n, (x, -.365, -1.135), (.262, .205, .135), 2.6, "corps", "clair", div=12, forme=bout)
        Tf = arbre(f)
        for k in range(3):
            pts = []
            for u in [-1 + 2 * q / 12 for q in range(13)]:
                p, nn, *_ = Tf.ray_cast(Vector((x + u * .125, -.34 + k * .085 + abs(u) * .02, 2)), Vector((0, 0, -1)))
                if p: pts.append(p + nn * .008)
            if len(pts) > 4: doigt(f"lacet{n}{k}", pts, .019, "corps", "violet")
        def sem(p): return Vector((p.x * (1 - .12 * p.y / .4), p.y, p.z))
        blob("semelle" + n, (x, -.12, -1.212), (.298, .442, .058), 3.2, "corps", "violet", div=14, forme=sem)

    # Bras articulés : épaule, manche, coude, avant-bras, poignet, paume et quatre doigts.
    for s, n in ((-1, "G"), (1, "D")):
        nd, av = "bras" + n, "avant" + n; E = Vector(PIVOTS[nd])
        def q(x, y, z): return E + Vector((s * x, y, z))
        blob("epaule" + n, E, (.19, .2, .2), 2, nd, "clair", div=12)
        tube("manche" + n, courbe(q(.02, 0, 0), q(.17, .01, -.05), q(.27, .0, -.16), q(.305, -.015, -.31), 16), lambda t: .168 + .02 * math.sin(t * math.pi), nd, "coque")
        blob("coude" + n, q(.315, -.02, -.35), (.155, .155, .155), 2, nd, "sombre", div=12)
        tube("avant" + n, courbe(q(.318, -.022, -.38), q(.33, -.035, -.46), q(.335, -.08, -.58), q(.33, -.14, -.68), 16), lambda t: .165 + .022 * math.sin(t * math.pi * .9), av, "coque")
        dirp = Vector((0, -.42, -.9)).normalized()
        tour("poignet" + n, arrondi([(0, -.04), (.2, -.04), (.2, .06), (0, .06)], .035), q(.33, -.15, -.69), dirp, av, "clair", seg=36)
        blob("paume" + n, q(.33, -.215, -.845), (.165, .115, .15), 2.5, av, "coque", div=14)
        for k in (-1, 0, 1):
            dx, l = k * .098, 1 - .10 * abs(k)
            doigt(f"doigt{n}{k}", courbe(q(.33 + dx * .9, -.235, -.90), q(.33 + dx, -.255, -.90 - .14 * l), q(.33 + dx, -.33, -.90 - .21 * l), q(.33 + dx * .95, -.41, -.90 - .175 * l), 18), .07, av)
        doigt("pouce" + n, courbe(q(.235, -.22, -.79), q(.165, -.26, -.82), q(.135, -.33, -.87), q(.165, -.40, -.92), 16), .068, av)

    # À ses pieds, sur l'accueil : deux livres, une gomme, un crayon, une boule de papier.
    def tourne(ang, c): 
        ca, sa = math.cos(ang), math.sin(ang)
        return lambda p: Vector((p.x * ca - p.y * sa, p.x * sa + p.y * ca, p.z))
    def livre(nom, c, r, ang, mat, noeud):
        f = tourne(ang, c); cx, cy, cz = c
        blob(nom + "bas", (cx, cy, cz - r[2] + .022), (r[0], r[1], .022), 9, noeud, mat, div=12, forme=f)
        blob(nom + "haut", (cx, cy, cz + r[2] - .022), (r[0], r[1], .022), 9, noeud, mat, div=12, forme=f)
        d = f(Vector((-r[0] + .02, 0, 0))); blob(nom + "dos", (cx + d.x, cy + d.y, cz), (.035, r[1], r[2]), 5, noeud, mat, div=12, forme=f)
        for k in range(5):
            blob(f"{nom}p{k}", (cx, cy, cz - r[2] + .044 + (k + .5) * (2 * r[2] - .088) / 5), (r[0] - .045, r[1] - .04, (2 * r[2] - .088) / 10), 9, noeud, "papier", div=8, forme=f)
    X, Y, Z = PIVOTS["livres"]
    livre("livreA", (X, Y, Z + .13), (.50, .38, .13), .12, "clair", "livres")
    livre("livreB", (X + .03, Y + .02, Z + .36), (.43, .34, .10), -.22, "orange", "livres")
    blob("gomme", (X - .05, Y - .05, Z + .515), (.13, .075, .055), 6, "livres", "coque", div=10, forme=tourne(.5, None))
    X, Y, Z = PIVOTS["crayon"]
    a = Vector((.94, -.30, 0)).normalized(); o0 = Vector((X - .50, Y + .06, Z + .083))
    tour("crayon", [(0, 0), (.08, 0), (.08, .78), (.079, .785)], o0, a, "crayon", "orange", seg=6)
    tour("bague-crayon", arrondi([(0, -.10), (.084, -.10), (.084, .0), (0, .0)], .01, 3), o0, a, "crayon", "clair", seg=28)
    tour("gomme-crayon", arrondi([(0, -.20), (.075, -.20), (.078, -.10), (0, -.10)], .035, 4), o0, a, "crayon", "rouge", seg=28)
    tour("bois", [(.079, .78), (.028, .96), (0, .96)], o0, a, "crayon", "papier", seg=28)
    tour("mine", [(.028, .955), (.004, 1.03), (0, 1.03)], o0, a, "crayon", "sombre", seg=20)
    import random
    from mathutils import noise
    def froisse(p):
        d = p.normalized(); k = 1 + .22 * noise.noise(d * 2.6) + .16 * abs(noise.noise(d * 6)) - .1 * abs(noise.noise(d * 11))
        return p * k
    o = blob("boulette", (X + .20, Y + .34, Z + .165), (.17, .17, .17), 2, "crayon", "papier", div=14, forme=froisse)

    # Un cœur et une bouffée de vapeur, pour ses humeurs.
    V, F = [], []; A, B = 56, 14
    for i in range(A):
        t = 2 * math.pi * i / A
        hx, hz = 16 * math.sin(t) ** 3 / 17, (13 * math.cos(t) - 5 * math.cos(2 * t) - 2 * math.cos(3 * t) - math.cos(4 * t) + 2.5) / 17
        for k in range(B + 1):
            u = -math.pi / 2 + math.pi * k / B
            V.append(Vector((hx * math.cos(u) ** .55 if abs(u) < 1.57 else 0, .42 * math.sin(u), hz * (math.cos(u) ** .55 if abs(u) < 1.57 else 0))) * .2)
    for i in range(A):
        for k in range(B):
            i2 = (i + 1) % A; F.append((i * (B + 1) + k, i2 * (B + 1) + k, i2 * (B + 1) + k + 1, i * (B + 1) + k + 1))
    objet("coeur", V, F, "coeur", "rouge")
    for k, (x, y, z, r0) in enumerate([(0, 0, 0, .17), (.14, .02, .05, .12), (-.13, 0, .04, .125), (.03, -.05, .13, .12)]):
        blob(f"nuage{k}", (x, y, z), (r0,) * 3, 2, "nuage", "papier", div=8)

    dire("triangles :", sum(len(p.vertices) - 2 for o, *_ in PIECES for p in o.data.polygons))

    # Ombres de contact (occlusion) calculées par Cycles, gardées par sommet.
    sc = bpy.context.scene; sc.render.engine = "CYCLES"
    sc.cycles.samples = 48
    sc.world = bpy.data.worlds.new("monde"); sc.world.use_nodes = True
    sc.world.light_settings.distance = 1.1
    sol = None
    CACHES = [o for o, nd, *_ in PIECES if nd in ("coeur", "nuage")]
    for o in CACHES: o.hide_render = True
    for o, nd, mat, uv in PIECES:
        if o in CACHES:
            a = o.data.color_attributes.new("ao", "FLOAT_COLOR", "POINT")
            for c in a.data: c.color = (1, 1, 1, 1)
            continue
        a = o.data.color_attributes.new("ao", "FLOAT_COLOR", "POINT"); o.data.color_attributes.active_color = a
        for x in bpy.context.selected_objects: x.select_set(False)
        o.select_set(True); bpy.context.view_layer.objects.active = o
        bpy.ops.object.bake(type="AO", target="VERTEX_COLORS")
    dire("occlusion calculée")

    def adoucir(me):
        """Les sommets cachés dans une autre pièce sont tout noirs et dentellent les bords :
        ils reprennent la valeur de leurs voisins visibles, puis on lisse."""
        ao = [c.color[0] for c in me.color_attributes["ao"].data]
        voisins = [[] for _ in ao]
        for a in me.edges:
            i, j = a.vertices; voisins[i].append(j); voisins[j].append(i)
        vu = [x > .3 for x in ao]
        for _ in range(8):
            neuf = {}
            for i, ok in enumerate(vu):
                if ok: continue
                v = [ao[j] for j in voisins[i] if vu[j]]
                if v: neuf[i] = sum(v) / len(v)
            for i, x in neuf.items(): ao[i] = x; vu[i] = True
        ao = [x if ok else .6 for x, ok in zip(ao, vu)]
        for _ in range(6):
            ao = [(x + sum(ao[j] for j in voisins[i])) / (1 + len(voisins[i])) for i, x in enumerate(ao)]
        return ao

    # Export compact : positions 16 bits, normales 16 bits, occlusion 8 bits, x y z de Blender → x z -y.
    R = 4.0; binaire = bytearray(); index = {"rayon": R, "pivots": {k: [v[0], v[2], -v[1]] for k, v in PIVOTS.items()}, "pieces": []}
    groupes = {}
    for o, nd, mat, uv in PIECES: groupes.setdefault((nd, mat), []).append((o, uv))
    def aligne():
        while len(binaire) % 4: binaire.append(0)
    for (nd, mat), objs in groupes.items():
        pv = Vector(PIVOTS[nd]); P, N, A, U, I = [], [], [], [], []
        for o, uv in objs:
            me = o.data; base = len(P) // 4; ao = adoucir(me)
            for v in me.vertices:
                p = v.co - pv
                P += [round(p.x / R * 32767), round(p.z / R * 32767), round(-p.y / R * 32767), 0]
                N += [round(v.normal.x * 32767), round(v.normal.z * 32767), round(-v.normal.y * 32767), 0]
                A += [max(0, min(255, round(ao[v.index] * 255)))]
                if uv: U += [(v.co.x - uv[0]) / uv[2], (v.co.z - uv[1]) / uv[3]]
            me.calc_loop_triangles()
            for t in me.loop_triangles: I += [base + k for k in t.vertices]
        e = {"noeud": nd, "matiere": mat, "sommets": len(P) // 4, "indices": len(I), "pos": len(binaire)}
        binaire += struct.pack(f"<{len(P)}h", *P); e["nor"] = len(binaire); binaire += struct.pack(f"<{len(N)}h", *N)
        e["ao"] = len(binaire); binaire += bytes(A); aligne()
        if U: e["uv"] = len(binaire); binaire += struct.pack(f"<{len(U)}f", *U)
        grand = len(P) // 4 > 65535; e["grand"] = grand; e["idx"] = len(binaire)
        binaire += struct.pack(f"<{len(I)}{'I' if grand else 'H'}", *I); aligne()
        index["pieces"].append(e)
    open(os.path.join(SORTIE, "robot.bin"), "wb").write(binaire)
    json.dump(index, open(os.path.join(SORTIE, "robot.json"), "w"), separators=(",", ":"))
    dire("export :", len(binaire) // 1024, "Ko")

    # Scène de contrôle, gardée dans robot.blend, et trois vues.
    fond = next(n for n in sc.world.node_tree.nodes if n.type == "BACKGROUND")
    fond.inputs[0].default_value = (.42, .32, .95, 1); fond.inputs[1].default_value = .55
    def zone(loc, taille, force, cible=(0, 0, 1)):
        l = bpy.data.lights.new("zone", "AREA"); l.size = taille; l.energy = force
        o = bpy.data.objects.new("zone", l); o.location = loc
        o.rotation_euler = (Vector(cible) - Vector(loc)).to_track_quat("-Z", "Y").to_euler(); bpy.context.collection.objects.link(o)
    zone((-3.5, -4, 5), 3, 420); zone((4, -2, 2.5), 2, 160); zone((1, 4, 4), 3, 300)
    cam = bpy.data.cameras.new("cam"); cam.lens = 70; co = bpy.data.objects.new("cam", cam); bpy.context.collection.objects.link(co); sc.camera = co
    for nom in ("AgX", "Standard"):
        try: sc.view_settings.view_transform = nom; break
        except TypeError: pass
    sc.cycles.samples = 64; sc.cycles.use_denoising = True
    try:
        pr = bpy.context.preferences.addons["cycles"].preferences; pr.compute_device_type = "OPTIX"; pr.refresh_devices()
        for d in pr.devices: d.use = True
        sc.cycles.device = "GPU"
    except Exception as ex: dire("carte graphique :", ex)
    sc.render.resolution_x, sc.render.resolution_y = 700, 820
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(ICI, "robot.blend"))
    for nom, loc in (("face", (0, -11, 1.1)), ("trois-quarts", (-6.5, -8.6, 2.2)), ("dos", (5, 9.5, 2.4))):
        co.location = loc; co.rotation_euler = (Vector((0, 0, .9)) - co.location).to_track_quat("-Z", "Y").to_euler()
        sc.render.filepath = os.path.join(ICI, "vues", nom + ".png"); bpy.ops.render.render(write_still=True)
    dire("FINI")
except Exception:
    dire(traceback.format_exc()); dire("ECHEC")
