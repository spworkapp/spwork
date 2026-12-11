/* SP WORK : app Chargement. On décrit les colis à expédier (à la main, depuis un fichier, ou en reprenant une affaire de
   Commercial), on choisit un véhicule ou un conteneur, et l'app propose un plan de chargement : où poser chaque colis, dans
   quel ordre, et combien de véhicules il faut. Toutes les cotes sont en centimètres, les poids en kilos.
   Repère : x = profondeur depuis le fond (paroi avant, côté cabine), y = largeur depuis le bord gauche, z = hauteur.
   Le plan en cours est gardé sur l'appareil ; rattaché à une affaire, il peut être enregistré dans l'affaire (champ « chargement »). */
(function () {
  'use strict';
  const SP = window.SP, h = SP.h, store = SP.store;
  const prefs = { get(k, d) { try { return localStorage.getItem('spwork.' + k) || d; } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem('spwork.' + k, v); } catch (e) { /* sans mémoire locale */ } } };

  /* ---------- catalogue : cotes utiles intérieures et charge utile usuelles, modifiables à l'écran ----------
     porte : [largeur, hauteur] de l'ouverture quand on charge par l'arrière d'une caisse fermée ; ouvert : pas de parois ou pas de toit. */
  const VEHICULES = [
    { id: 'fourgon12', fam: 'Route', nom: 'Fourgon 12 m³ (3,5 t)', L: 330, l: 178, H: 190, cu: 1200, porte: [156, 180] },
    { id: 'camion20', fam: 'Route', nom: 'Camion 20 m³ (3,5 t)', L: 420, l: 205, H: 220, cu: 800, porte: [200, 215] },
    { id: 'porteur12', fam: 'Route', nom: 'Porteur 12 t', L: 620, l: 245, H: 240, cu: 5500 },
    { id: 'porteur19', fam: 'Route', nom: 'Porteur 19 t', L: 750, l: 245, H: 250, cu: 9500 },
    { id: 'porteur26', fam: 'Route', nom: 'Porteur 26 t', L: 900, l: 245, H: 260, cu: 13500 },
    { id: 'semi-taut', fam: 'Route', nom: 'Semi tautliner (bâchée)', L: 1360, l: 248, H: 270, cu: 24000 },
    { id: 'semi-mega', fam: 'Route', nom: 'Semi tautliner Mega (3 m utiles)', L: 1360, l: 248, H: 300, cu: 24000 },
    { id: 'semi-fourgon', fam: 'Route', nom: 'Semi fourgon', L: 1360, l: 246, H: 265, cu: 24000, porte: [244, 260] },
    { id: 'semi-plateau', fam: 'Route', nom: 'Semi plateau', L: 1360, l: 250, H: 270, cu: 26000, ouvert: true },
    { id: 'semi-surb', fam: 'Route', nom: 'Semi surbaissée (porte-engins)', L: 1300, l: 255, H: 310, cu: 28000, ouvert: true },
    { id: 'c20', fam: 'Maritime', nom: 'Conteneur 20\' Dry (standard)', L: 590, l: 235, H: 239, cu: 28200, porte: [234, 228] },
    { id: 'c40', fam: 'Maritime', nom: 'Conteneur 40\' Dry (standard)', L: 1203, l: 235, H: 239, cu: 26700, porte: [234, 228] },
    { id: 'c40hc', fam: 'Maritime', nom: 'Conteneur 40\' High Cube', L: 1203, l: 235, H: 269, cu: 26500, porte: [234, 258] },
    { id: 'c45hc', fam: 'Maritime', nom: 'Conteneur 45\' High Cube', L: 1355, l: 235, H: 269, cu: 27600, porte: [234, 258] },
    { id: 'c20ot', fam: 'Maritime', nom: 'Conteneur 20\' Open Top', L: 590, l: 235, H: 235, cu: 28100, ouvert: true },
    { id: 'c40ot', fam: 'Maritime', nom: 'Conteneur 40\' Open Top', L: 1203, l: 235, H: 235, cu: 26600, ouvert: true },
    { id: 'c20fr', fam: 'Maritime', nom: 'Conteneur 20\' Flat Rack', L: 562, l: 223, H: 223, cu: 30000, ouvert: true },
    { id: 'c40fr', fam: 'Maritime', nom: 'Conteneur 40\' Flat Rack', L: 1165, l: 235, H: 196, cu: 39000, ouvert: true },
    { id: 'c20rf', fam: 'Maritime', nom: 'Conteneur 20\' Reefer (frigorifique)', L: 545, l: 229, H: 226, cu: 27400, porte: [229, 226] },
    { id: 'c40rf', fam: 'Maritime', nom: 'Conteneur 40\' Reefer High Cube', L: 1158, l: 229, H: 254, cu: 29000, porte: [229, 254] },
    { id: 'pmc-bas', fam: 'Aérien', nom: 'Palette avion PMC (pont inférieur)', L: 304, l: 230, H: 160, cu: 4500, ouvert: true },
    { id: 'pmc-haut', fam: 'Aérien', nom: 'Palette avion PMC (pont principal)', L: 304, l: 230, H: 244, cu: 6000, ouvert: true },
    { id: 'libre', fam: 'Autre', nom: 'Dimensions libres', L: 600, l: 240, H: 240, cu: 10000 }
  ];
  const AUTOS = {
    'auto-route': { nom: 'Meilleur choix · véhicule routier', ids: ['fourgon12', 'camion20', 'porteur12', 'porteur19', 'porteur26', 'semi-taut', 'semi-mega'] },
    'auto-mer': { nom: 'Meilleur choix · conteneur maritime', ids: ['c20', 'c40', 'c40hc', 'c45hc'] }
  };
  const vehicule = id => VEHICULES.find(v => v.id === id) || VEHICULES[5];
  const COULEURS = ['#E03A14', '#7A8792', '#D9A441', '#3E8E7E', '#8C6BB1', '#4F81BD', '#B5651D', '#9AA33A', '#C2577A', '#5B6168'];
  const EXEMPLE = [
    ['Caisse export machine', 240, 160, 180, 1850, 2, true, false], ['Caisse armoire électrique', 120, 100, 210, 620, 3, false, false],
    ['Caisse-palette 1200 × 800', 120, 80, 100, 340, 14, true, false], ['Caisse pièces détachées', 100, 60, 60, 120, 18, true, true],
    ['Caisse longue (arbres)', 420, 60, 50, 480, 3, true, false], ['Palette de calage', 120, 80, 45, 90, 4, true, false]
  ];

  /* ---------- petits outils ---------- */
  const nb = v => { const n = parseFloat(String(v == null ? '' : v).replace(/\s/g, '').replace(',', '.')); return isFinite(n) && n > 0 ? n : 0; };
  const fmt = (n, d) => SP.fmt(n, d || 0);
  const m3 = cm3 => fmt(cm3 / 1e6, cm3 / 1e6 >= 100 ? 0 : 1) + ' m³';
  const kg = n => fmt(Math.round(n)) + ' kg';
  const pluriel = (n, un, plusieurs) => n + ' ' + (n > 1 ? plusieurs : un);
  const uid = () => 'c' + Math.random().toString(36).slice(2, 9);
  const couleur = (plan, c) => COULEURS[Math.max(0, plan.colis.indexOf(c)) % COULEURS.length];
  /* « 12 caisses export 1200 × 800 × 600 » : on en tire les trois cotes. En millimètres si la plus grande atteint 400, sinon en centimètres. */
  function cotes(texte) {
    const m = String(texte || '').match(/(\d+(?:[.,]\d+)?)\s*(mm|cm|m)?\s*[x×*]\s*(\d+(?:[.,]\d+)?)\s*(mm|cm|m)?\s*[x×*]\s*(\d+(?:[.,]\d+)?)\s*(mm|cm|m)?/i);
    if (!m) return null;
    const v = [nb(m[1]), nb(m[3]), nb(m[5])], u = (m[6] || m[4] || m[2] || '').toLowerCase();
    const k = u === 'mm' ? 0.1 : u === 'cm' ? 1 : u === 'm' ? 100 : Math.max(...v) >= 400 ? 0.1 : 1;
    return v.map(x => Math.round(x * k * 10) / 10);
  }
  const colisNeuf = o => Object.assign({ id: uid(), des: '', L: 0, l: 0, h: 0, poids: 0, qte: 1, gerbable: true, couchable: false }, o || {});
  const complet = c => c.L > 0 && c.l > 0 && c.h > 0 && c.qte > 0;

  /* ---------- le plan en cours, gardé sur l'appareil ---------- */
  const planVide = () => ({ vehicule: 'semi-taut', dims: null, jeu: 0, colis: [], affaire: null });
  function lirePlan() {
    try {
      const p = JSON.parse(prefs.get('chg.plan', '') || 'null');
      if (p && Array.isArray(p.colis)) return Object.assign(planVide(), p, { colis: p.colis.map(colisNeuf) });
    } catch (e) { /* plan illisible : on repart de zéro */ }
    return planVide();
  }
  let S = null;
  const garder = () => { if (S) prefs.set('chg.plan', JSON.stringify(S.plan)); };
  /* le véhicule tel qu'il sera calculé : le catalogue, corrigé par les cotes saisies à l'écran */
  function gabarit(id, dims) {
    const v = vehicule(id);
    return Object.assign({}, v, dims ? { L: dims.L || v.L, l: dims.l || v.l, H: dims.H || v.H, cu: dims.cu || v.cu } : null);
  }

  /* =====================================================================
     Calcul du plan : heuristique « à points extrêmes »
     ===================================================================== */
  /* les façons de poser un colis : debout tourné ou non d'un quart de tour ; les six faces s'il peut être couché */
  function poses(c) {
    const b = c.couchable ? [[c.L, c.l, c.h], [c.l, c.L, c.h], [c.L, c.h, c.l], [c.h, c.L, c.l], [c.l, c.h, c.L], [c.h, c.l, c.L]] : [[c.L, c.l, c.h], [c.l, c.L, c.h]];
    const vus = new Set();
    return b.filter(d => { const k = d.join('x'); if (vus.has(k)) return false; vus.add(k); return true; });
  }
  const EPS = 1e-6;
  /* remplit un véhicule avec les unités données, dans l'ordre du tri ; rend ce qui est posé et ce qui reste */
  function remplir(unites, V, jeu, tri, serre) {
    const L = V.L + jeu, W = V.l + jeu, H = V.H, places = [], restes = [], echec = new Set();
    let pts = [[0, 0, 0]], poids = 0;
    const libre = (p, dx, dy, dz) => {
      for (let i = 0; i < places.length; i++) {
        const q = places[i];
        if (p[0] < q.x + q.ex - EPS && p[0] + dx > q.x + EPS && p[1] < q.y + q.ey - EPS && p[1] + dy > q.y + EPS && p[2] < q.z + q.dz - EPS && p[2] + dz > q.z + EPS) return false;
      }
      return true;
    };
    const appui = (p, dx, dy) => { // au sol, ou porté sur 70 % de sa base par des colis gerbables
      if (p[2] < EPS) return true;
      let aire = 0;
      for (let i = 0; i < places.length; i++) {
        const q = places[i];
        if (Math.abs(q.z + q.dz - p[2]) > EPS) continue;
        const ox = Math.min(p[0] + dx, q.x + q.ex) - Math.max(p[0], q.x), oy = Math.min(p[1] + dy, q.y + q.ey) - Math.max(p[1], q.y);
        if (ox <= EPS || oy <= EPS) continue;
        if (!q.u.c.gerbable) return false;
        aire += ox * oy;
      }
      return aire >= 0.7 * dx * dy;
    };
    const glisser = (pt, a) => { // recule le point le long d'un axe jusqu'au premier obstacle
      const b = (a + 1) % 3, c = (a + 2) % 3; let m = 0;
      for (let i = 0; i < places.length; i++) {
        const q = places[i], o = [q.x, q.y, q.z], e = [q.ex, q.ey, q.dz];
        if (o[a] + e[a] <= pt[a] + EPS && o[b] <= pt[b] + EPS && pt[b] < o[b] + e[b] - EPS && o[c] <= pt[c] + EPS && pt[c] < o[c] + e[c] - EPS) m = Math.max(m, o[a] + e[a]);
      }
      const r = pt.slice(); r[a] = m; return r;
    };
    const ordre = Array.isArray(tri) ? tri : unites.slice().sort(tri);
    for (let n = 0; n < ordre.length; n++) {
      const u = ordre[n];
      if (echec.has(u.c.id) || poids + u.poids > V.cu + EPS) { echec.add(u.c.id); restes.push(u); continue; }
      pts.sort((a, b) => a[0] - b[0] || a[2] - b[2] || a[1] - b[1]);
      let best = null;
      for (let i = 0; i < pts.length && !best; i++) {
        const p = pts[i];
        for (let k = 0; k < u.dims.length; k++) {
          const d = u.dims[k], dx = d[0] + jeu, dy = d[1] + jeu, dz = d[2];
          if (p[0] + dx > L + EPS || p[1] + dy > W + EPS || p[2] + dz > H + EPS) continue;
          if (best && (serre ? dx >= best.dx : dx <= best.dx)) continue;
          if (!libre(p, dx, dy, dz) || !appui(p, dx, dy)) continue;
          best = { p, d, dx, dy, dz };
        }
      }
      if (!best) { echec.add(u.c.id); restes.push(u); continue; }
      const p = best.p, q = { u, x: p[0], y: p[1], z: p[2], dx: best.d[0], dy: best.d[1], dz: best.dz, ex: best.dx, ey: best.dy };
      places.push(q); poids += u.poids;
      const neufs = [[q.x + q.ex, q.y, q.z], [q.x, q.y + q.ey, q.z], [q.x, q.y, q.z + q.dz]], tous = [];
      neufs.forEach((pt, a) => { tous.push(pt, glisser(pt, (a + 1) % 3), glisser(pt, (a + 2) % 3)); });
      const cles = new Set();
      pts = pts.filter(x => x !== p).concat(tous).filter(x => {
        if (x[0] >= L - EPS || x[1] >= W - EPS || x[2] >= H - EPS) return false;
        const k = Math.round(x[0] * 10) + '/' + Math.round(x[1] * 10) + '/' + Math.round(x[2] * 10);
        if (cles.has(k)) return false; cles.add(k); return true;
      });
    }
    return { places, restes, poids };
  }
  const TRIS = [
    (a, b) => b.v - a.v, // les plus volumineux d'abord
    (a, b) => b.base - a.base || b.v - a.v, // les plus grandes emprises au sol
    (a, b) => b.long - a.long || b.v - a.v, // les plus longs
    (a, b) => b.c.h - a.c.h || b.v - a.v // les plus hauts
  ];
  /* ordres qui tiennent compte des masses */
  const TRIS_POIDS = [
    (a, b) => b.poids - a.poids || b.v - a.v, // les plus lourds d'abord
    (a, b) => a.poids - b.poids || b.v - a.v, // les plus légers d'abord
    (a, b) => b.poids / b.v - a.poids / a.v || b.v - a.v // les plus denses d'abord
  ];
  /* les colis lourds au milieu de la file, les légers partagés entre le fond et les portes */
  function lourdsAuMilieu(unites, part) {
    const parPoids = unites.slice().sort((a, b) => a.poids - b.poids), n = Math.floor(parPoids.length * (1 - part));
    const legers = parPoids.slice(0, n), lourds = parPoids.slice(n), v = (a, b) => b.v - a.v;
    return legers.filter((u, i) => i % 2 === 0).sort(v).concat(lourds.sort(v), legers.filter((u, i) => i % 2 === 1).sort(v));
  }
  /* Répartition des masses. Le centre de gravité doit tomber entre 35 et 65 % de la longueur ; on vise 45 à 55 %.
     Trois leviers, sans jamais défaire l'empilement : échanger des colis de mêmes cotes pour mettre les lourds au milieu,
     retourner le chargement (fond ↔ portes), et avancer l'ensemble vers les portes quand il reste de la longueur. */
  const ZONE = [0.35, 0.65], VISE = [0.45, 0.55];
  function equilibrer(places, V) {
    const P = places.reduce((s, q) => s + q.u.poids, 0), long = places.reduce((s, q) => Math.max(s, q.x + q.dx), 0);
    if (!(P > 0)) return { places, cg: null, ecart: 0, decal: 0, long };
    const marge = Math.max(0, V.L - long);
    const retourne = l => l.map(q => Object.assign({}, q, { x: long - q.x - q.dx }));
    const recentre = l => {
      const groupes = new Map(), neuf = new Map();
      l.forEach(q => { const k = [q.dx, q.dy, q.dz, q.u.c.gerbable ? 1 : 0].join('/'); if (!groupes.has(k)) groupes.set(k, []); groupes.get(k).push(q); });
      groupes.forEach(g => {
        const us = g.map(q => q.u).sort((a, b) => b.poids - a.poids);
        if (us[0].poids === us[us.length - 1].poids) return;
        g.slice().sort((a, b) => Math.abs(a.x + a.dx / 2 - long / 2) - Math.abs(b.x + b.dx / 2 - long / 2) || a.z - b.z).forEach((q, i) => neuf.set(q, us[i]));
      });
      return neuf.size ? l.map(q => neuf.has(q) ? Object.assign({}, q, { u: neuf.get(q) }) : q) : null;
    };
    const mesure = l => {
      const g = l.reduce((s, q) => s + q.u.poids * (q.x + q.dx / 2), 0) / P;
      const decal = Math.min(marge, Math.max(0, Math.ceil(VISE[0] * V.L - g)));
      const cg = (g + decal) / V.L;
      return { l, decal, cg, ecart: Math.max(0, VISE[0] - cg, cg - VISE[1]) };
    };
    const variantes = [places, recentre(places), retourne(places)];
    variantes.push(recentre(variantes[2]));
    let top = null;
    variantes.forEach(l => { if (!l) return; const m = mesure(l); if (!top || m.ecart < top.ecart - 0.002) top = m; });
    return { places: top.decal ? top.l.map(q => Object.assign({}, q, { x: q.x + top.decal })) : top.l, cg: top.cg, ecart: top.ecart, decal: top.decal, long };
  }
  /* plusieurs essais (ordres de tri, colis gerbables en premier ou non, pose serrée ou large) :
     on garde le plus rempli, puis à remplissage égal le mieux équilibré, puis le plus court */
  function meilleur(unites, V, jeu, leger) {
    const essais = [];
    TRIS.slice(0, leger ? 2 : 4).concat(leger ? TRIS_POIDS.slice(0, 1) : TRIS_POIDS).forEach(t => {
      [true, false].forEach(g => { [true, false].forEach(serre => {
        if (leger && !serre) return;
        essais.push([g ? (a, b) => (b.c.gerbable ? 1 : 0) - (a.c.gerbable ? 1 : 0) || t(a, b) : t, serre]);
      }); });
    });
    (leger ? [0.5] : [0.5, 0.34, 0.2]).forEach(part => { essais.push([lourdsAuMilieu(unites, part), true]); if (!leger) essais.push([lourdsAuMilieu(unites, part), false]); });
    let top = null;
    essais.forEach(e => {
      const r = remplir(unites, V, jeu, e[0], e[1]);
      r.vol = r.places.reduce((s, q) => s + q.u.v, 0);
      Object.assign(r, equilibrer(r.places, V));
      if (!top || r.vol > top.vol + EPS || (Math.abs(r.vol - top.vol) <= EPS && (r.ecart < top.ecart - 0.005 || (r.ecart <= top.ecart + 0.005 && r.long < top.long - EPS)))) top = r;
    });
    return top;
  }
  /* le plan complet pour un type de véhicule : autant de véhicules qu'il en faut, et les colis qui ne peuvent pas y entrer */
  function planifier(plan, V, leger) {
    const jeu = nb(plan.jeu), impossibles = [];
    let unites = [];
    plan.colis.filter(complet).forEach(c => {
      const dims = poses(c).filter(d => d[0] <= V.L + EPS && d[1] <= V.l + EPS && d[2] <= V.H + EPS && (!V.porte || V.ouvert || (d[1] <= V.porte[0] + EPS && d[2] <= V.porte[1] + EPS)));
      const poids = nb(c.poids);
      const raison = poids > V.cu ? 'trop lourd pour la charge utile' : !dims.length ? (poses(c).some(d => d[0] <= V.L && d[1] <= V.l && d[2] <= V.H) ? 'ne passe pas la porte' : 'trop grand pour ce véhicule') : '';
      if (raison) { impossibles.push({ c, n: c.qte, raison }); return; }
      const u = { c, dims, poids, v: c.L * c.l * c.h, base: c.L * c.l, long: Math.max(c.L, c.l) };
      for (let i = 0; i < Math.min(c.qte, 2000); i++) unites.push(u);
    });
    const camions = [];
    while (unites.length && camions.length < 30) {
      const r = meilleur(unites, V, jeu, leger || unites.length > 160);
      if (!r.places.length) break;
      r.places.sort((a, b) => a.x - b.x || a.z - b.z || a.y - b.y);
      camions.push({ places: r.places, poids: r.poids, vol: r.vol, long: r.long, cg: r.cg, decal: r.decal,
        sol: r.places.filter(q => q.z < EPS).reduce((s, q) => s + q.dx * q.dy, 0) });
      unites = r.restes;
    }
    const reste = new Map(); unites.forEach(u => reste.set(u.c, (reste.get(u.c) || 0) + 1));
    reste.forEach((n, c) => impossibles.push({ c, n, raison: 'pas de place trouvée' }));
    return { V, camions, impossibles, nImp: impossibles.reduce((s, x) => s + x.n, 0) };
  }
  function calculer(plan) {
    const auto = AUTOS[plan.vehicule];
    if (!auto) return planifier(plan, gabarit(plan.vehicule, plan.dims));
    let top = null;
    auto.ids.forEach(id => {
      const r = planifier(plan, gabarit(id), true), vol = r.V.L * r.V.l * r.V.H;
      if (!top || r.nImp < top.r.nImp || (r.nImp === top.r.nImp && (r.camions.length < top.r.camions.length || (r.camions.length === top.r.camions.length && vol < top.vol)))) top = { r, vol };
    });
    return Object.assign(planifier(plan, top.r.V), { choisi: true });
  }

  /* =====================================================================
     Vues : 3D (Three.js, chargé à la demande) et plans 2D
     ===================================================================== */
  let threeP = null;
  function chargerThree() {
    if (window.THREE) return Promise.resolve();
    if (!threeP) threeP = new Promise((ok, ko) => { const s = document.createElement('script'); s.src = 'js/vendor/three.min.js'; s.onload = () => ok(); s.onerror = () => { threeP = null; ko(new Error('three')); }; document.head.appendChild(s); });
    return threeP;
  }
  const sombre = () => document.documentElement.getAttribute('data-theme') !== 'light';
  /* la vue 3D : on tourne en glissant, on zoome à la molette ; l'image n'est recalculée que lorsqu'elle change */
  function vue3D(boite) {
    const THREE = window.THREE;
    const canvas = h('canvas', { 'aria-label': 'Vue 3D du chargement : glisser pour tourner, molette pour zoomer' });
    boite.replaceChildren(canvas);
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(34, 2, 1, 20000), groupe = new THREE.Group();
    scene.add(groupe, new THREE.AmbientLight(0xffffff, 0.72));
    const soleil = new THREE.DirectionalLight(0xffffff, 0.62); soleil.position.set(-0.5, 1, 0.8); scene.add(soleil);
    let lacet = -0.62, tangage = 0.42, recul = 1, portee = 1000, centre = new THREE.Vector3(), meshes = [], demande = 0, mort = false;
    let decor = null;
    const cadrer = () => {
      const d = portee * recul * Math.min(2.2, Math.max(1, 1.5 / camera.aspect)); // en portrait, on recule pour tout voir
      camera.position.set(centre.x + d * Math.cos(tangage) * Math.sin(lacet), centre.y + d * Math.sin(tangage), centre.z + d * Math.cos(tangage) * Math.cos(lacet));
      camera.lookAt(centre);
    };
    const dessiner = () => {
      if (mort || demande) return;
      demande = requestAnimationFrame(() => { demande = 0; if (mort) return; cadrer(); renderer.render(scene, camera); });
    };
    const tailler = () => { const w = boite.clientWidth || 1, hh = boite.clientHeight || 1; renderer.setSize(w, hh, false); camera.aspect = w / hh; camera.updateProjectionMatrix(); dessiner(); };
    const ro = new ResizeObserver(tailler); ro.observe(boite);
    let prise = null;
    canvas.addEventListener('pointerdown', e => { prise = { x: e.clientX, y: e.clientY }; try { canvas.setPointerCapture(e.pointerId); } catch (x) { /* rien */ } });
    canvas.addEventListener('pointermove', e => { if (!prise) return; lacet -= (e.clientX - prise.x) * 0.008; tangage = Math.min(1.45, Math.max(0.05, tangage + (e.clientY - prise.y) * 0.006)); prise = { x: e.clientX, y: e.clientY }; dessiner(); });
    const lacher = () => { prise = null; }; canvas.addEventListener('pointerup', lacher); canvas.addEventListener('pointercancel', lacher);
    canvas.addEventListener('wheel', e => { e.preventDefault(); recul = Math.min(2.4, Math.max(0.35, recul * (e.deltaY > 0 ? 1.1 : 0.9))); dessiner(); }, { passive: false });
    const vider = () => {
      groupe.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) { if (o.material.map) o.material.map.dispose(); o.material.dispose(); } });
      while (groupe.children.length) groupe.remove(groupe.children[0]);
      meshes = [];
    };
    const numero = n => { // petite étiquette ronde portant le numéro d'ordre
      const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
      x.fillStyle = 'rgba(11,12,14,.82)'; x.beginPath(); x.arc(32, 32, 28, 0, 7); x.fill();
      x.fillStyle = '#fff'; x.font = '700 ' + (n > 99 ? 24 : 30) + 'px Barlow, Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(String(n), 32, 34);
      return new THREE.CanvasTexture(c);
    };
    return {
      montrer(plan, V, camion) {
        vider();
        const nuit = sombre(), trait = nuit ? 0xffffff : 0x4B5157;
        const caisse = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(V.L, V.H, V.l)), new THREE.LineBasicMaterial({ color: trait, transparent: true, opacity: V.ouvert ? 0.16 : 0.42 }));
        caisse.position.set(V.L / 2, V.H / 2, V.l / 2);
        const sol = new THREE.Mesh(new THREE.BoxGeometry(V.L, 4, V.l), new THREE.MeshLambertMaterial({ color: nuit ? 0x2A2E33 : 0xCFC9C0 }));
        sol.position.set(V.L / 2, -2, V.l / 2);
        const fond = new THREE.Mesh(new THREE.BoxGeometry(3, V.H, V.l), new THREE.MeshLambertMaterial({ color: nuit ? 0x2A2E33 : 0xCFC9C0, transparent: true, opacity: 0.55 }));
        fond.position.set(-1.5, V.H / 2, V.l / 2);
        groupe.add(caisse, sol, fond);
        decor = { caisse, sol, fond };
        camion.places.forEach((q, i) => {
          const g = new THREE.Group(), geo = new THREE.BoxGeometry(q.dx, q.dz, q.dy);
          g.add(new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: new THREE.Color(couleur(plan, q.u.c)) })));
          g.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color: 0x0B0C0E, transparent: true, opacity: 0.55 })));
          if (camion.places.length <= 150) {
            const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: numero(i + 1), transparent: true }));
            const t = Math.max(14, Math.min(34, Math.min(q.dx, q.dy) * 0.5)); s.scale.set(t, t, 1); s.position.set(0, q.dz / 2 + t * 0.55, 0); g.add(s);
          }
          g.position.set(q.x + q.dx / 2, q.z + q.dz / 2, q.y + q.dy / 2);
          groupe.add(g); meshes.push(g);
        });
        centre.set(V.L / 2, V.H * 0.4, V.l / 2);
        portee = Math.max(V.L * 1.25, V.H * 2.6, V.l * 2.6) + 260;
        tailler();
      },
      etape(k) { meshes.forEach((m, i) => { m.visible = i < k; }); dessiner(); },
      /* l'image de la vue, telle qu'elle est tournée à l'écran, pour l'impression : grand format, couleurs « papier » même en mode nuit */
      image() {
        if (mort || !decor) return '';
        const w = 1800, hh = Math.round(w * (boite.clientHeight || 1) / (boite.clientWidth || 2));
        const avant = [decor.caisse.material.color.getHex(), decor.sol.material.color.getHex(), decor.fond.material.color.getHex()];
        decor.caisse.material.color.set(0x4B5157); decor.sol.material.color.set(0xCFC9C0); decor.fond.material.color.set(0xCFC9C0);
        renderer.setPixelRatio(1); renderer.setSize(w, hh, false); camera.aspect = w / hh; camera.updateProjectionMatrix();
        cadrer(); renderer.render(scene, camera);
        let url = ''; try { url = canvas.toDataURL('image/png'); } catch (e) { /* image indisponible */ }
        decor.caisse.material.color.set(avant[0]); decor.sol.material.color.set(avant[1]); decor.fond.material.color.set(avant[2]);
        renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1)); tailler();
        return url;
      },
      detruire() { mort = true; cancelAnimationFrame(demande); ro.disconnect(); vider(); renderer.dispose(); try { renderer.forceContextLoss(); } catch (e) { /* rien */ } }
    };
  }
  /* un plan 2D : dessus (x, y) ou côté (x, z). Les colis du bas sont dessinés d'abord, ceux du dessus par-dessus. */
  function vue2D(plan, V, camion, cote, k) {
    const c = h('canvas', { class: 'chg-plan', role: 'img', 'aria-label': cote ? 'Vue de côté du chargement' : 'Vue de dessus du chargement' });
    const haut = cote ? V.H : V.l;
    const peindre = () => {
      const w = c.clientWidth || 600, e = w / V.L, hh = Math.max(40, Math.round(haut * e)), r = Math.min(2, window.devicePixelRatio || 1);
      c.style.height = hh + 'px'; c.width = Math.round(w * r); c.height = Math.round(hh * r);
      const x = c.getContext('2d'); x.setTransform(r, 0, 0, r, 0, 0);
      const nuit = sombre() && !(S && S.papier); // sur papier, toujours en clair
      x.fillStyle = nuit ? '#171A1F' : '#F8F6F3'; x.fillRect(0, 0, w, hh);
      const vus = camion.places.map((q, i) => ({ q, i })).filter(o => o.i < k).sort((a, b) => cote ? b.q.y - a.q.y : a.q.z - b.q.z);
      x.font = '600 11px Barlow, Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineWidth = 1;
      vus.forEach(o => {
        const q = o.q, px = q.x * e, py = cote ? hh - (q.z + q.dz) * e : q.y * e, pw = q.dx * e, ph = (cote ? q.dz : q.dy) * e;
        x.fillStyle = couleur(plan, q.u.c); x.fillRect(px, py, pw, ph);
        x.strokeStyle = 'rgba(11,12,14,.7)'; x.strokeRect(px + 0.5, py + 0.5, Math.max(0, pw - 1), Math.max(0, ph - 1));
        if (pw > 16 && ph > 13) { x.fillStyle = '#fff'; x.fillText(String(o.i + 1), px + pw / 2, py + ph / 2 + 0.5); }
      });
      x.strokeStyle = nuit ? 'rgba(255,255,255,.4)' : 'rgba(75,81,87,.7)'; x.lineWidth = 2; x.strokeRect(1, 1, w - 2, hh - 2);
    };
    const ro = new ResizeObserver(peindre); ro.observe(c);
    return { el: c, peindre(n) { if (n != null) k = n; peindre(); }, detruire() { ro.disconnect(); } };
  }

  /* =====================================================================
     Écran
     ===================================================================== */
  function mount(main) {
    S = { plan: lirePlan(), res: null, onglet: 0, vues: [], trois: null, el: {}, minuteur: 0, subs: [] };
    const st = S;
    const bar = h('div', { class: 'lv-bar' },
      h('button', { class: 'btn sm', type: 'button', onclick: choisirAffaire }, SP.icon('euro'), 'Reprendre une affaire'),
      h('button', { class: 'btn sm', type: 'button', onclick: importer }, SP.icon('upload'), 'Importer'),
      h('span', { class: 'grow' }),
      h('button', { class: 'btn sm', type: 'button', onclick: () => (S && S.imprimer ? S.imprimer() : window.print()) }, SP.icon('doc'), 'Imprimer'),
      h('button', { class: 'btn sm danger', type: 'button', onclick: async () => {
        if (!S.plan.colis.length && !S.plan.affaire) return;
        if (!await SP.confirm('Vider le plan de chargement en cours ? Les colis saisis seront effacés de cet appareil.', 'Vider le plan', true)) return;
        S.plan = Object.assign(planVide(), { vehicule: S.plan.vehicule }); garder(); gauche(); calcul();
      } }, SP.icon('trash'), 'Vider'));
    S.el.gauche = h('div', { class: 'chg-gauche' }); S.el.droite = h('div', { class: 'chg-droite' }); S.el.titre = h('div', { class: 'chg-lien' });
    main.appendChild(h('div', { class: 'lv chg' }, bar, h('div', { class: 'lv-body' }, h('div', { class: 'pane chg-pane' },
      h('div', { class: 'pane-head' }, h('h2', { text: 'Plan de chargement' })), S.el.titre,
      h('div', { class: 'chg-grille' }, S.el.gauche, S.el.droite)))));
    /* avant d'imprimer, la vue 3D est figée en image : un dessin WebGL ne s'imprime pas de façon fiable */
    const papier = oui => { if (S !== st) return; st.papier = oui; st.vues.forEach(v => v.peindre()); };
    const apresImpression = () => papier(false);
    window.addEventListener('afterprint', apresImpression); S.subs.push(() => window.removeEventListener('afterprint', apresImpression));
    const avantImpression = () => {
      papier(true);
      if (S !== st || !st.trois || Date.now() - (st.figee || 0) < 3000) return; // déjà figée par le bouton Imprimer
      const boite = S.el.droite.querySelector('.chg-3d'), url = st.trois.image();
      if (!boite || !url) return;
      let img = boite.querySelector('.chg-3d-img');
      if (!img) { img = h('img', { class: 'chg-3d-img', alt: 'Vue 3D du chargement' }); boite.appendChild(img); }
      img.src = url; st.figee = Date.now();
    };
    window.addEventListener('beforeprint', avantImpression); S.subs.push(() => window.removeEventListener('beforeprint', avantImpression));
    S.imprimer = () => { avantImpression(); const img = S.el.droite.querySelector('.chg-3d-img'); const go = () => window.print(); if (img && !img.complete) { img.onload = go; img.onerror = go; } else go(); };
    const surTheme = () => { if (S === st) resultat(); };
    window.addEventListener('sp-theme', surTheme); S.subs.push(() => window.removeEventListener('sp-theme', surTheme));
    document.documentElement.classList.add('chg-page'); S.subs.push(() => document.documentElement.classList.remove('chg-page')); // repère pour les règles d'impression
    gauche(); calcul();
    return () => { clearTimeout(st.minuteur); st.subs.forEach(f => f()); nettoyer(st); if (S === st) S = null; };
  }
  function nettoyer(st) { st.vues.forEach(v => v.detruire()); st.vues = []; if (st.trois) { st.trois.detruire(); st.trois = null; } }
  const relancer = () => { garder(); clearTimeout(S.minuteur); S.minuteur = setTimeout(calcul, 260); };

  /* ----- colonne de gauche : le véhicule et les colis (redessinée seulement quand la liste change, pour ne pas perdre la saisie) ----- */
  function gauche() {
    const p = S.plan, auto = !!AUTOS[p.vehicule];
    const fams = [...new Set(VEHICULES.map(v => v.fam))];
    const choix = h('select', { class: 'input', id: 'chg-vehicule', 'aria-label': 'Véhicule ou conteneur', onchange: () => { p.vehicule = choix.value; p.dims = null; garder(); gauche(); calcul(); } },
      h('optgroup', { label: 'Laisser l\'application choisir' }, Object.keys(AUTOS).map(id => h('option', { value: id, text: AUTOS[id].nom, selected: p.vehicule === id }))),
      fams.map(f => h('optgroup', { label: f }, VEHICULES.filter(v => v.fam === f).map(v => h('option', { value: v.id, text: v.nom, selected: p.vehicule === v.id })))));
    const V = auto ? null : gabarit(p.vehicule, p.dims);
    const cote = (cle, lib, unite) => {
      const i = h('input', { class: 'input num', id: 'chg-v-' + cle, type: 'text', inputmode: 'decimal', value: V ? String(V[cle]) : '', disabled: auto, oninput: () => {
        const b = gabarit(p.vehicule, p.dims); p.dims = { L: b.L, l: b.l, H: b.H, cu: b.cu }; p.dims[cle] = nb(i.value) || b[cle]; relancer();
      } });
      return h('label', { class: 'field' }, h('span', { text: lib + ' (' + unite + ')' }), i);
    };
    const jeu = h('input', { class: 'input num', id: 'chg-jeu', type: 'text', inputmode: 'decimal', value: p.jeu ? String(p.jeu) : '0', oninput: () => { p.jeu = nb(jeu.value); relancer(); } });
    const blocV = h('section', { class: 'card chg-bloc' },
      h('h3', { text: 'Véhicule ou conteneur' }), choix,
      h('div', { class: 'chg-cotes' }, cote('L', 'Longueur', 'cm'), cote('l', 'Largeur', 'cm'), cote('H', 'Hauteur', 'cm'), cote('cu', 'Charge utile', 'kg'),
        h('label', { class: 'field' }, h('span', { title: 'Espace laissé entre deux colis', text: 'Jeu (cm)' }), jeu)),
      h('p', { class: 'small muted', text: auto ? 'L\'application essaie chaque modèle et retient celui qui demande le moins de véhicules, puis le plus petit.'
        : 'Cotes utiles et charge utile usuelles : elles varient d\'un transporteur ou d\'un armateur à l\'autre. Corrigez-les ici avec les valeurs confirmées. Le jeu est l\'espace laissé entre deux colis.' }));

    const lignes = h('div', { class: 'chg-colis' });
    p.colis.forEach((c, i) => lignes.appendChild(ligneColis(c, i)));
    const total = h('div', { class: 'small muted chg-total' }); S.el.total = total;
    const blocC = h('section', { class: 'card chg-bloc' },
      h('div', { class: 'row' }, h('h3', { class: 'grow', text: 'Colis à charger' }),
        h('button', { class: 'btn sm primary', type: 'button', onclick: () => { p.colis.push(colisNeuf()); garder(); gauche(); const d = S.el.gauche.querySelector('.chg-ligne:last-child input'); if (d) d.focus(); } }, SP.icon('plus'), 'Colis')),
      lignes,
      p.colis.length ? total : h('div', { class: 'chg-vide' },
        h('p', { class: 'muted', text: 'Ajoutez les colis un par un, reprenez les lignes d\'une affaire de Commercial, ou importez un fichier Excel.' }),
        h('div', { class: 'row' },
          h('button', { class: 'btn', type: 'button', onclick: choisirAffaire }, SP.icon('euro'), 'Reprendre une affaire'),
          h('button', { class: 'btn', type: 'button', onclick: () => { p.colis = EXEMPLE.map(e => colisNeuf({ des: e[0], L: e[1], l: e[2], h: e[3], poids: e[4], qte: e[5], gerbable: e[6], couchable: e[7] })); garder(); gauche(); calcul(); } }, 'Charger un exemple'))),
      p.colis.length ? h('p', { class: 'small muted', text: 'Poids unitaire. « Gerbable » : on peut poser un autre colis dessus. « Couché » : le colis peut être basculé sur n\'importe quelle face.' }) : null);
    S.el.gauche.replaceChildren(blocV, blocC);
    majTitre(); majTotal();
  }
  function ligneColis(c, i) {
    const p = S.plan;
    const champ = (cle, lib, court, texte) => {
      const el = h('input', { class: 'input' + (texte ? '' : ' num'), type: 'text', inputmode: texte ? null : 'decimal', 'aria-label': lib + ' du colis ' + (i + 1), placeholder: texte ? 'Désignation du colis' : '0',
        value: texte ? c[cle] : (c[cle] ? String(c[cle]) : ''), oninput: () => { c[cle] = texte ? el.value : (cle === 'qte' ? Math.round(nb(el.value)) : nb(el.value)); majTotal(); relancer(); } });
      return texte ? el : h('label', { class: 'chg-ch' }, h('span', { 'aria-hidden': 'true', text: court }), el);
    };
    const coche = (cle, lib, court) => { const el = h('input', { type: 'checkbox', 'aria-label': lib + ' : colis ' + (i + 1), checked: !!c[cle], onchange: () => { c[cle] = el.checked; relancer(); } }); return h('label', { class: 'chg-ch chg-coche', title: lib }, h('span', { 'aria-hidden': 'true', text: court }), el); };
    return h('div', { class: 'chg-ligne' },
      h('i', { class: 'chg-puce', style: 'background:' + COULEURS[i % COULEURS.length], 'aria-hidden': 'true' }),
      champ('des', 'Désignation', '', true),
      h('button', { class: 'iconbtn', type: 'button', 'aria-label': 'Retirer le colis ' + (i + 1), onclick: () => { p.colis.splice(i, 1); garder(); gauche(); calcul(); } }, SP.icon('trash')),
      champ('L', 'Longueur', 'Long. cm'), champ('l', 'Largeur', 'Larg. cm'), champ('h', 'Hauteur', 'Haut. cm'), champ('poids', 'Poids', 'Poids kg'), champ('qte', 'Quantité', 'Quantité'),
      coche('gerbable', 'Gerbable : on peut poser un autre colis dessus', 'Gerbable'), coche('couchable', 'Peut être couché sur n\'importe quelle face', 'Couché'));
  }
  function majTotal() {
    if (!S.el.total) return;
    const l = S.plan.colis.filter(complet), n = l.reduce((s, c) => s + c.qte, 0);
    S.el.total.textContent = n ? pluriel(n, 'colis', 'colis') + ' · ' + m3(l.reduce((s, c) => s + c.L * c.l * c.h * c.qte, 0)) + ' · ' + kg(l.reduce((s, c) => s + nb(c.poids) * c.qte, 0))
      : 'Renseignez les trois cotes et la quantité de chaque colis.';
  }
  function majTitre() {
    const a = S.plan.affaire;
    S.el.titre.replaceChildren(...(a ? [
      h('span', { class: 'pill neutral', text: 'Affaire' }), h('b', { text: a.client || 'Client à préciser' }), h('span', { class: 'muted', text: a.titre || '' }), h('span', { class: 'grow' }),
      h('button', { class: 'btn sm primary', type: 'button', onclick: enregistrerAffaire }, SP.icon('check'), 'Enregistrer dans l\'affaire'),
      h('button', { class: 'btn sm', type: 'button', onclick: () => { S.plan.affaire = null; garder(); majTitre(); } }, 'Détacher')] : []));
    S.el.titre.style.display = a ? '' : 'none';
  }

  /* ----- colonne de droite : le résultat ----- */
  function calcul() {
    if (!S) return;
    clearTimeout(S.minuteur);
    S.res = S.plan.colis.some(complet) ? calculer(S.plan) : null;
    if (S.res && S.onglet >= S.res.camions.length) S.onglet = 0;
    resultat();
  }
  const position = (q, V) => (q.x < 1 ? 'au fond' : 'à ' + fmt(q.x) + ' cm du fond') + ' · ' + (q.y < 1 ? 'bord gauche' : 'à ' + fmt(q.y) + ' cm de la gauche') + ' · ' + (q.z < 1 ? 'au sol' : 'à ' + fmt(q.z) + ' cm de haut');
  function resultat() {
    const st = S, r = S.res, box = S.el.droite;
    nettoyer(st);
    if (!r) { box.replaceChildren(h('div', { class: 'card empty', text: 'Le plan de chargement s\'affichera ici dès qu\'un colis aura ses trois cotes.' })); return; }
    const V = r.V, n = r.camions.length, volV = V.L * V.l * V.H;
    const out = [];
    if (r.choisi) out.push(h('div', { class: 'notice info' }, h('b', { text: 'Véhicule retenu : ' + V.nom + '. ' }), fmt(V.L) + ' × ' + fmt(V.l) + ' × ' + fmt(V.H) + ' cm, charge utile ' + kg(V.cu) + '.'));
    if (!n) { out.push(h('div', { class: 'notice' }, h('b', { text: 'Aucun colis ne peut être chargé dans ce véhicule. ' }), 'Choisissez un modèle plus grand ou vérifiez les cotes.')); }
    const c = r.camions[S.onglet];
    if (c) {
      const tv = c.vol / volV * 100, tp = c.poids / V.cu * 100, cg = c.cg == null ? null : Math.round(c.cg * 100), malCentre = cg != null && (cg < ZONE[0] * 100 || cg > ZONE[1] * 100);
      out.push(h('div', { class: 'stats chg-stats' },
        h('div', { class: n > 1 ? 'alerte' : null }, h('b', { text: String(n) }), h('span', { text: n > 1 ? 'Véhicules nécessaires' : 'Véhicule nécessaire' }), h('small', { text: V.nom })),
        h('div', null, h('b', { text: fmt(tv) + ' %' }), h('span', { text: 'Volume occupé' }), h('small', { text: m3(c.vol) + ' sur ' + m3(volV) })),
        h('div', { class: tp > 100 ? 'alerte' : null }, h('b', { text: fmt(tp) + ' %' }), h('span', { text: 'Charge utile' }), h('small', { text: kg(c.poids) + ' sur ' + kg(V.cu) })),
        h('div', null, h('b', { text: fmt(c.long / 100, 2) + ' m' }), h('span', { text: 'Plancher utilisé' }), h('small', { text: 'sur ' + fmt(V.L / 100, 2) + ' m · ' + fmt(c.sol / (V.L * V.l) * 100) + ' % du sol' }))));
      if (n > 1) out.push(h('div', { class: 'seg chg-onglets', role: 'group', 'aria-label': 'Véhicule affiché' }, r.camions.map((x, i) =>
        h('button', { type: 'button', 'aria-pressed': String(i === S.onglet), onclick: () => { S.onglet = i; resultat(); } }, 'Véhicule ' + (i + 1) + ' · ' + x.places.length + ' colis'))));
      if (malCentre) out.push(h('div', { class: 'notice' }, h('b', { text: 'Charge mal répartie. ' }), 'Le centre de gravité est à ' + cg + ' % de la longueur (' + (cg < 35 ? 'trop vers le fond' : 'trop vers les portes') + '), malgré le placement des colis lourds au plus près du milieu. Répartissez sur un véhicule de plus ou voyez avec le transporteur.'));
      else if (cg != null) out.push(h('div', { class: 'notice info' }, h('b', { text: 'Masses réparties : centre de gravité à ' + cg + ' % de la longueur. ' }), 'Zone à respecter : 35 à 65 % depuis le fond.' + (c.decal >= 1 ? ' Pour y parvenir, le chargement démarre à ' + fmt(c.decal) + ' cm du fond : calez ou sanglez ce vide côté cabine.' : '')));
    }
    if (r.impossibles.length) out.push(h('div', { class: 'notice' }, h('b', { text: pluriel(r.nImp, 'colis non chargé', 'colis non chargés') + ' : ' }),
      r.impossibles.map(x => x.n + ' × ' + (x.c.des || 'colis sans nom') + ' (' + x.raison + ')').join(' ; ') + '.'));
    if (c) {
      const total = c.places.length;
      const boite3 = h('div', { class: 'chg-3d' }, h('div', { class: 'empty', text: 'Vue 3D…' }));
      const lib = h('b', { class: 'num' }), curseur = h('input', { type: 'range', id: 'chg-etape', min: '0', max: String(total), value: String(total), 'aria-label': 'Étape de chargement', oninput: () => montrerEtape(Number(curseur.value)) });
      const dessus = vue2D(S.plan, V, c, false, total), cote = vue2D(S.plan, V, c, true, total);
      st.vues.push(dessus, cote);
      const rangs = c.places.map((q, i) => h('li', { class: 'chg-rang' },
        h('span', { class: 'chg-no num', style: 'background:' + couleur(S.plan, q.u.c), text: String(i + 1) }),
        h('span', { class: 'grow' }, h('b', { text: q.u.c.des || 'Colis sans nom' }), h('span', { class: 'small muted', text: position(q, V) })),
        h('span', { class: 'small num chg-dim', text: fmt(q.dx) + ' × ' + fmt(q.dy) + ' × ' + fmt(q.dz) + (q.u.poids ? ' · ' + kg(q.u.poids) : '') })));
      const montrerEtape = k => {
        lib.textContent = k === total ? 'Chargement complet · ' + total + ' colis' : 'Étape ' + k + ' sur ' + total;
        if (st.trois) st.trois.etape(k);
        dessus.peindre(k); cote.peindre(k);
        rangs.forEach((li, i) => li.classList.toggle('apres', i >= k));
      };
      out.push(h('section', { class: 'card chg-bloc' },
        h('div', { class: 'row' }, h('h3', { class: 'grow', text: 'Vue 3D' }), h('span', { class: 'small muted chg-aide', text: 'Glisser pour tourner · molette pour zoomer' })),
        boite3,
        h('div', { class: 'chg-etape' }, h('label', { for: 'chg-etape', class: 'small muted', text: 'Ordre de chargement' }), curseur, lib)));
      out.push(h('section', { class: 'card chg-bloc' },
        h('h3', { text: 'Vue de dessus' }), h('div', { class: 'chg-reperes small muted' }, h('span', { text: '← Fond (côté cabine)' }), h('span', { text: 'Portes →' })), dessus.el,
        h('h3', { text: 'Vue de côté' }), cote.el));
      out.push(h('section', { class: 'card chg-bloc' },
        h('h3', { text: 'Ordre de chargement' }),
        h('p', { class: 'small muted', text: 'On charge du fond vers les portes, dans l\'ordre des numéros. Cotes posées : profondeur × largeur × hauteur, en cm.' }),
        h('ol', { class: 'chg-ordre' }, rangs)));
      box.replaceChildren(...out);
      montrerEtape(total);
      chargerThree().then(() => {
        if (S !== st || !boite3.isConnected) return;
        try { st.trois = vue3D(boite3); st.trois.montrer(st.plan, V, c); st.trois.etape(Number(curseur.value)); }
        catch (e) { boite3.replaceChildren(h('div', { class: 'empty', text: 'Vue 3D indisponible sur cet appareil : les deux plans ci-dessous restent valables.' })); }
      }).catch(() => { if (boite3.isConnected) boite3.replaceChildren(h('div', { class: 'empty', text: 'Vue 3D indisponible : les deux plans ci-dessous restent valables.' })); });
      return;
    }
    box.replaceChildren(...out);
  }

  /* ---------- reprise d'une affaire de Commercial ---------- */
  function colisDepuisAffaire(a) {
    const lignes = ((a.devis && a.devis.lignes) || []).filter(l => l.des);
    const src = lignes.length ? lignes.map(l => ({ des: l.des, qte: nb(l.qte) || 1 })) : [{ des: a.titre || '', qte: 1 }];
    return src.map(l => {
      const d = cotes(l.des), q = String(l.des).match(/^\s*(\d{1,4})\s+\D/); // sans ligne de devis, « 12 caisses… » : la quantité est dans le texte
      const qte = lignes.length ? l.qte : (q ? Number(q[1]) : 1);
      return colisNeuf({ des: l.des, L: d ? d[0] : 0, l: d ? d[1] : 0, h: d ? d[2] : 0, qte: Math.max(1, Math.round(qte)) });
    });
  }
  function choisirAffaire() {
    const m = SP.modal({ titre: 'Reprendre une affaire', large: true });
    const etats = { ouverte: new Map(), commande: new Map() };
    const cherche = h('input', { class: 'input', id: 'chg-cherche', type: 'search', placeholder: 'Client, objet, n° de devis…', 'aria-label': 'Rechercher une affaire', oninput: () => lister() });
    const zone = h('div', { class: 'list' });
    const offs = Object.keys(etats).map(e => store.watch({ coll: 'affaires', where: ['etat', '==', e] }, x => { if (x) { etats[e] = x; lister(); } }));
    const fermer = m.close; m.close = () => { offs.forEach(f => f()); fermer(); };
    function lister() {
      const f = SP.norm(cherche.value);
      const l = [...etats.commande.entries(), ...etats.ouverte.entries()].map(e => Object.assign({ id: e[0] }, e[1]))
        .filter(a => !f || SP.norm([a.client, a.titre, a.devis && a.devis.numero, a.commande && a.commande.numero].join(' ')).indexOf(f) >= 0).slice(0, 60);
      zone.replaceChildren(...(l.length ? l.map(a => h('button', { class: 'item', type: 'button', onclick: () => prendre(a) },
        h('span', { class: 'grow' }, h('span', { class: 't', text: a.client || 'Client à préciser' }), h('br'), h('span', { class: 's', text: a.titre || 'Affaire sans objet' })),
        a.chargement ? h('span', { class: 'pill ok', text: 'Plan enregistré' }) : null,
        h('span', { class: 'pill neutral', text: a.etat === 'commande' ? 'Commande' : 'En cours' })))
        : [h('div', { class: 'empty', text: 'Aucune affaire en cours ne correspond.' })]));
    }
    async function prendre(a) {
      if (S.plan.colis.length && !await SP.confirm('Remplacer les colis déjà saisis par ceux de cette affaire ?', 'Remplacer')) return;
      const g = a.chargement;
      S.plan = g && Array.isArray(g.colis) && g.colis.length
        ? Object.assign(planVide(), { vehicule: g.vehicule || S.plan.vehicule, dims: g.dims || null, jeu: g.jeu || 0, colis: g.colis.map(colisNeuf) })
        : Object.assign(planVide(), { vehicule: S.plan.vehicule, dims: S.plan.dims, jeu: S.plan.jeu, colis: colisDepuisAffaire(a) });
      S.plan.affaire = { id: a.id, client: a.client || '', titre: a.titre || '' };
      garder(); gauche(); calcul(); m.close();
      const manque = S.plan.colis.filter(c => !complet(c)).length;
      SP.toast(g && g.colis ? 'Plan enregistré de l\'affaire rechargé.' : manque ? 'Affaire reprise : complétez les cotes de ' + pluriel(manque, 'ligne', 'lignes') + '.' : 'Affaire reprise : ajoutez les poids pour un plan complet.');
    }
    m.body.append(h('p', { class: 'small muted', style: 'margin:0', text: 'Les lignes du devis deviennent des colis. Les cotes écrites dans la désignation (par exemple « 1200 × 800 × 600 ») sont reprises ; les poids restent à saisir.' }), cherche, zone);
    m.setActions(h('button', { class: 'btn', type: 'button', onclick: () => m.close() }, 'Annuler'));
    lister();
  }
  async function enregistrerAffaire() {
    const ref = S.plan.affaire; if (!ref) return;
    const a = await store.get('affaires', ref.id);
    if (!a) { SP.toast('Affaire introuvable : elle a peut-être été supprimée.', true); return; }
    const d = Object.assign({}, a); delete d.id;
    d.chargement = { vehicule: S.plan.vehicule, dims: S.plan.dims, jeu: S.plan.jeu, colis: S.plan.colis.filter(c => c.des || complet(c)), maj: new Date().toISOString() };
    if (await store.update('affaires', ref.id, d)) SP.toast('Plan de chargement enregistré dans l\'affaire.');
  }

  /* ---------- import d'un fichier Excel ou CSV ---------- */
  function importer() {
    const oui = v => !/^(non|n|0|false|faux)$/i.test(String(v || '').trim());
    SP.importer({
      titre: 'Importer une liste de colis',
      aide: 'Une ligne par type de colis : désignation, longueur, largeur, hauteur (en centimètres), poids unitaire (en kilos) et quantité. Les colis importés s\'ajoutent à ceux déjà saisis.',
      champs: [
        { id: 'des', label: 'Désignation', alias: ['designation', 'libelle', 'colis', 'article', 'description', 'reference'] },
        { id: 'L', label: 'Longueur', requis: true, alias: ['longueur', 'long', '=l', 'length'] },
        { id: 'l', label: 'Largeur', requis: true, alias: ['largeur', 'larg', 'width'] },
        { id: 'h', label: 'Hauteur', requis: true, alias: ['hauteur', 'haut', '=h', 'height'] },
        { id: 'poids', label: 'Poids unitaire', alias: ['poids', 'masse', 'kg', 'weight'] },
        { id: 'qte', label: 'Quantité', alias: ['quantite', 'qte', 'nombre', 'nb', 'qty'] },
        { id: 'gerbable', label: 'Gerbable (oui / non)', alias: ['gerbable', 'empilable'] }
      ],
      resume: rows => { const ok = rows.filter(r => nb(r.L) && nb(r.l) && nb(r.h)); return ok.length + ' type(s) de colis lisibles sur ' + rows.length + ' ligne(s).'; },
      onValide: async rows => {
        const neufs = rows.filter(r => nb(r.L) && nb(r.l) && nb(r.h)).map(r => colisNeuf({ des: String(r.des || '').trim(), L: nb(r.L), l: nb(r.l), h: nb(r.h), poids: nb(r.poids), qte: Math.max(1, Math.round(nb(r.qte)) || 1), gerbable: r.gerbable === '' ? true : oui(r.gerbable) }));
        if (S) { S.plan.colis = S.plan.colis.concat(neufs); garder(); gauche(); calcul(); }
        return neufs.length + ' type(s) de colis ajouté(s) au plan.';
      }
    });
  }

  SP.chargement = { calculer, cotes, vehicules: VEHICULES, autos: AUTOS }; // le calcul seul, réutilisable ailleurs (et pour le contrôler)
  SP.registerApp({ id: 'chargement', nom: 'Chargement', icone: 'container', etat: 'actif', desc: 'Plan de chargement optimal d\'un camion ou d\'un conteneur.', mount });
})();
