/* SP WORK : socle commun (interface, stockage partagé, navigation). Chaque app s'enregistre avec SP.registerApp. */
(function () {
  'use strict';
  const SP = window.SP = { apps: [] };

  /* ---------- DOM ---------- */
  SP.h = function (tag, attrs) {
    const el = document.createElement(tag);
    if (attrs) for (const k in attrs) {
      const v = attrs[k];
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
      else if (k === 'value') el.value = v;
      else if (k === 'checked' || k === 'disabled' || k === 'selected') el[k] = !!v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (let i = 2; i < arguments.length; i++) add(el, arguments[i]);
    return el;
  };
  function add(el, c) {
    if (c == null || c === false) return;
    if (Array.isArray(c)) c.forEach(x => add(el, x));
    else el.appendChild(c.nodeType ? c : document.createTextNode(String(c)));
  }
  const h = SP.h;

  const ICONS = {
    truck: 'M3 6h11v10H3zM14 9h4l3 3v4h-7M7 19a2 2 0 100-4 2 2 0 000 4zM17 19a2 2 0 100-4 2 2 0 000 4z',
    calendar: 'M4 6h16v14H4zM4 10h16M8 3v5M16 3v5',
    users: 'M9 11a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM2.5 20c.6-3.4 3.2-5.5 6.5-5.5s5.900 2.100 6.500 5.500M16 4.500a3.500 3.500 0 010 6.500M18 14.800c1.900.700 3.200 2.500 3.600 5.200',
    box: 'M3 8l9-5 9 5v8l-9 5-9-5zM3 8l9 5 9-5M12 13v8',
    chart: 'M4 20V4M4 20h16M8 16v-5M12 16V8M16 16v-3',
    wrench: 'M14.500 6.500a4 4 0 005 5L10 21l-3-3 9.500-9.500a4 4 0 01-2-2zM14.500 6.500l3-3',
    shield: 'M12 3l8 3v6c0 4.500-3.200 7.800-8 9-4.800-1.200-8-4.500-8-9V6zM9 12l2 2 4-4',
    gear: 'M12 15.500a3.500 3.500 0 100-7 3.500 3.500 0 000 7zM19 12l2-1-1.500-3.500-2.200.600-1.500-1.500.600-2.200L13 3l-1 2-1-2-3.400 1.400.600 2.200-1.500 1.500-2.200-.600L3 11l2 1-2 1 1.500 3.500 2.200-.600 1.500 1.500-.600 2.200L11 21l1-2 1 2 3.400-1.400-.600-2.200 1.500-1.500 2.200.600L21 13z',
    plus: 'M12 5v14M5 12h14',
    check: 'M5 12.500l4.500 4.500L19 7.500',
    up: 'M6 14l6-6 6 6', down: 'M6 10l6 6 6-6', left: 'M14 6l-6 6 6 6', right: 'M10 6l6 6-6 6',
    pin: 'M12 21s-6.500-6-6.500-11a6.500 6.500 0 0113 0c0 5-6.500 11-6.500 11zM12 12.500a2.500 2.500 0 100-5 2.500 2.500 0 000 5z',
    upload: 'M12 16V4M7 9l5-5 5 5M4 20h16',
    search: 'M10.500 17a6.500 6.500 0 100-13 6.500 6.500 0 000 13zM15.500 15.500L21 21',
    trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
    edit: 'M4 20h4L19 9l-4-4L4 16zM13.500 6.500l4 4',
    route: 'M6 19a2 2 0 100-4 2 2 0 000 4zM18 9a2 2 0 100-4 2 2 0 000 4zM8 17h6a3 3 0 000-6h-4a3 3 0 010-6h6',
    doc: 'M6 3h9l4 4v14H6zM14 3v5h5M9 13h7M9 17h7',
    factory: 'M3 21V10l6 4v-4l6 4V4h6v17zM7 17h2M12 17h2M17 17h2',
    euro: 'M17 6.500A6 6 0 007 12a6 6 0 0010 5.500M4 10.500h9M4 13.500h9',
    close: 'M6 6l12 12M18 6L6 18',
    target: 'M12 21a9 9 0 100-18 9 9 0 000 18zM12 15a3 3 0 100-6 3 3 0 000 6zM12 1v4M12 19v4M1 12h4M19 12h4',
    ext: 'M14 4h6v6M20 4l-9 9M18 14v6H4V6h6',
    clipboard: 'M8 5h8v3H8zM8 6H5v15h14V6h-3M9 12h6M9 16h6',
    sun: 'M12 16a4 4 0 100-8 4 4 0 000 8zM12 2v2.500M12 19.500V22M2 12h2.500M19.500 12H22M4.900 4.900l1.800 1.800M17.300 17.300l1.800 1.800M4.900 19.100l1.800-1.800M17.300 6.700l1.800-1.800',
    moon: 'M20 14.500A8 8 0 019.500 4a8 8 0 1010.500 10.500z',
    phone: 'M6 3h3l2 5-2 1.500a12 12 0 005.500 5.500L16 13l5 2v3a3 3 0 01-3 3C10 21 3 14 3 6a3 3 0 013-3z',
    mail: 'M3 6h18v12H3zM3 7l9 6 9-6',
    clock: 'M12 21a9 9 0 100-18 9 9 0 000 18zM12 7v5l3 2',
    flag: 'M5 21V4M5 4h12l-2.500 4 2.500 4H5',
    kanban: 'M4 4h4v14H4zM10 4h4v9h-4zM16 4h4v11h-4z',
    container: 'M3 7h18v11H3zM7.500 10v5M12 10v5M16.500 10v5'
  };
  SP.icon = function (name) {
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('fill', 'none'); s.setAttribute('stroke', 'currentColor');
    s.setAttribute('stroke-width', '1.800'); s.setAttribute('stroke-linecap', 'round'); s.setAttribute('stroke-linejoin', 'round');
    s.setAttribute('aria-hidden', 'true'); s.setAttribute('class', 'ico');
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    p.setAttribute('d', ICONS[name] || ICONS.box); s.appendChild(p);
    return s;
  };

  /* ---------- petits outils ---------- */
  SP.norm = function (s) {
    return String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ').trim();
  };
  SP.today = function () { return SP.isoDate(new Date()); };
  SP.isoDate = function (d) {
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  };
  SP.addDays = function (iso, n) { const p = iso.split('-').map(Number); return SP.isoDate(new Date(p[0], p[1] - 1, p[2] + n)); };
  SP.frDate = function (iso, court) {
    const p = String(iso || '').split('-').map(Number);
    if (p.length !== 3 || !p[0]) return iso || '';
    const d = new Date(p[0], p[1] - 1, p[2]);
    return d.toLocaleDateString('fr-FR', court ? { weekday: 'short', day: 'numeric', month: 'short' } : { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  };
  SP.fmt = function (n, dec) { return Number(n || 0).toLocaleString('fr-FR', { maximumFractionDigits: dec || 0, minimumFractionDigits: dec || 0 }); };
  SP.uid = function () { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); };

  /* ---------- pointeur « main » ----------
     Pour tout ce qui se saisit et se déplace (cartes du Planning, caisse de l'accueil, carte de Livraison) : main ouverte au repos,
     main fermée tant qu'on tient. Main claire cernée d'un trait foncé, manchette orange, ombre douce : elle se voit sur fond clair
     comme sur fond sombre. Le point actif est au creux de la main. */
  (function () {
    const TRAIT = '#17161A', arr = n => Math.round(n * 100) / 100;
    /* un doigt : capsule à bout rond, inclinée autour de sa base pour ouvrir la main en éventail */
    const doigt = (cx, w, haut, angle) => {
      const r = w / 2, a = angle * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
      const p = (x, y) => { x -= cx; y -= 26; return arr(cx + x * c - y * s) + ' ' + arr(26 + x * s + y * c); };
      return 'M' + p(cx - r, 28.4) + 'L' + p(cx - r, haut + r) + 'A' + r + ' ' + r + ' 0 0 1 ' + p(cx + r, haut + r) + 'L' + p(cx + r, 28.4) + 'Z';
    };
    /* la paume et le pouce d'un seul tracé, puis les quatre doigts (repliés quand la main est fermée) */
    const formes = tenu => (tenu
      ? ['M14.9 23.6L15.6 24.6H37.3V29.4C37.3 34.4 34.6 37 33 39.2H21C18.9 37.6 15.4 34.85 13.3 32.13L10.12 27.76A2.6 2.6 0 0 1 14.32 24.7Z',
        doigt(17.5, 5, 16.4, -3), doigt(23.5, 5.2, 15.2, -1), doigt(29.5, 5, 16, 1.5), doigt(35.1, 4.4, 18.2, 4)]
      : ['M14.75 22.6L15.6 24.6H37.3V29.4C37.3 34.4 34.6 37 33 39.2H21C18.9 37.6 15.55 35.31 13.33 33.01L5.34 24.74A2.6 2.6 0 0 1 9.08 21.12L12.56 24.72Q14.6 26.4 14.75 22.6Z',
        doigt(17.5, 5, 7.6, -5.5), doigt(23.5, 5.2, 4.6, -1.5), doigt(29.5, 5, 6.6, 3), doigt(35.1, 4.4, 11.6, 8)]
    ).map(d => '<path d="' + d + '"/>').join('');
    const manchette = '<rect x="19.2" y="37.8" width="15.6" height="4.8" rx="2"/>';
    /* de bas en haut : l'ombre, la silhouette foncée qui fait le contour et sépare les doigts, la main, la manchette */
    const svg = (tenu, px) => {
      const f = formes(tenu);
      return '<svg xmlns="http://www.w3.org/2000/svg" width="' + px + '" height="' + px + '" viewBox="-0.3 2.8 45 45">'
        + '<defs><linearGradient id="a" gradientUnits="userSpaceOnUse" x1="0" y1="4.6" x2="0" y2="39"><stop offset=".3" stop-color="#FFFFFF"/><stop offset=".72" stop-color="#EDEDF1"/><stop offset="1" stop-color="#C6C6D0"/></linearGradient>'
        + '<linearGradient id="b" gradientUnits="userSpaceOnUse" x1="19" y1="38" x2="35" y2="43"><stop offset="0" stop-color="#FF6A2E"/><stop offset="1" stop-color="#D8370F"/></linearGradient>'
        + '<filter id="o" x="-30%" y="-30%" width="160%" height="170%"><feGaussianBlur stdDeviation="' + (tenu ? 1 : 1.5) + '"/></filter></defs>'
        + '<g filter="url(#o)" opacity="' + (tenu ? .5 : .36) + '" transform="translate(0 ' + (tenu ? 1 : 2.1) + ')">' + f + manchette + '</g>'
        + '<g fill="' + TRAIT + '" stroke="' + TRAIT + '" stroke-width="3" stroke-linejoin="round">' + f + manchette + '</g>'
        + '<g fill="url(#a)">' + f + '</g><g fill="url(#b)">' + manchette + '</g>'
        + '<path d="M21.8 39.5H32.2" fill="none" stroke="#FFFFFF" stroke-opacity=".55" stroke-width=".9" stroke-linecap="round"/></svg>';
    };
    const image = (tenu, px, x, y) => 'url("data:image/svg+xml,' + encodeURIComponent(svg(tenu, px)) + '") ' + x + ' ' + y;
    /* 36 px ; au bord de la fenêtre, les navigateurs refusent les pointeurs de plus de 32 px : la même main en 32 px prend alors le relais */
    const pointeur = (tenu, repli) => image(tenu, 36, 21, 17) + ', ' + image(tenu, 32, 19, 15) + ', ' + repli;
    const prise = pointeur(false, 'grab'), tenu = pointeur(true, 'grabbing');
    SP.curseur = { prise, tenu };
    const st = document.createElement('style');
    st.textContent = '.pl-card[draggable="true"],.home3d canvas,.map{cursor:' + prise + '}'
      + '.pl-card[draggable="true"]:active,.home3d canvas:active,.map:active{cursor:' + tenu + '}';
    document.head.appendChild(st);
  })();

  /* ---------- thème « cinéma », repris du film SP Emballage × SP WORK (styles dans sp-cinema.css) ----------
     nuit = l'univers du film, par défaut au bureau ; jour = l'écran du téléphone dans le film, par défaut pour les chauffeurs
     (plus lisible en plein soleil). Le bouton de la barre du haut bascule, et le choix est gardé sur l'appareil. */
  /* une ancienne page d'accueil gardée en cache par le navigateur n'a pas encore le lien vers la feuille du thème : on l'ajoute */
  if (!document.querySelector('link[href*="sp-cinema.css"]')) document.head.appendChild(h('link', { rel: 'stylesheet', href: 'sp-cinema.css' }));
  /* même précaution pour l'habillage « Cockpit » (sp-cockpit.css), qui doit rester la dernière feuille chargée */
  if (!document.querySelector('link[href*="sp-cockpit.css"]')) document.head.appendChild(h('link', { rel: 'stylesheet', href: 'sp-cockpit.css' }));
  const theme = SP.theme = {
    choisi() { try { const t = localStorage.getItem('spwork.theme'); return t === 'dark' || t === 'light' ? t : ''; } catch (e) { return ''; } },
    actuel() { return document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark'; },
    parDefaut() { const p = SP.auth && SP.auth.profil; return p && p.role !== 'bureau' ? 'light' : 'dark'; },
    /* « passager » : thème d'un écran précis (la connexion est toujours en nuit), sans le retenir pour le prochain lancement */
    poser(t, passager) {
      t = t === 'light' ? 'light' : 'dark';
      const change = document.documentElement.getAttribute('data-theme') !== t;
      document.documentElement.setAttribute('data-theme', t);
      const meta = document.querySelector('meta[name="theme-color"]'); if (meta) meta.setAttribute('content', t === 'light' ? '#4B5157' : '#0B0C0E');
      if (!passager) { try { localStorage.setItem('spwork.theme.dernier', t); } catch (e) { /* sans mémoire locale */ } }
      majLogo();
      if (change) { renderStatus(); window.dispatchEvent(new CustomEvent('sp-theme', { detail: t })); }
    },
    appliquer() { theme.poser(theme.choisi() || theme.parDefaut()); },
    basculer() { const t = theme.actuel() === 'dark' ? 'light' : 'dark'; try { localStorage.setItem('spwork.theme', t); } catch (e) { /* sans mémoire locale */ } theme.poser(t); renderStatus(); }
  };
  /* logo.png a un fond blanc : pour la nuit, on en tire une version transparente (rouge avivé, gris éclairci), comme sur la carte de fin du film */
  let logoNuit = null;
  SP.logoSombre = function () {
    if (!logoNuit) logoNuit = new Promise(res => {
      const img = new Image();
      img.onload = () => {
        try {
          const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
          const x = c.getContext('2d'); x.drawImage(img, 0, 0);
          const d = x.getImageData(0, 0, c.width, c.height), p = d.data, borne = v => Math.max(0, Math.min(255, Math.round(v)));
          for (let i = 0; i < p.length; i += 4) {
            const r = p[i], g = p[i + 1], b = p[i + 2];
            if (r - b > 50 && r - g > 40) { p[i] = 240; p[i + 1] = 66; p[i + 2] = 18; p[i + 3] = borne((255 - g) / 197 * 255); }
            else { p[i] = 214; p[i + 1] = 217; p[i + 2] = 221; p[i + 3] = borne((255 - r) / 180 * 255); }
          }
          x.putImageData(d, 0, 0); res(c.toDataURL('image/png'));
        } catch (e) { res(''); }
      };
      img.onerror = () => res('');
      img.src = 'logo.png';
    });
    return logoNuit;
  };
  function majLogo() {
    const box = document.querySelector('#sp-top .sp-logo'), img = box && box.querySelector('img');
    if (!img) return;
    if (theme.actuel() === 'light') { box.classList.remove('nuit'); if (img.getAttribute('src') !== 'logo.png') img.setAttribute('src', 'logo.png'); return; }
    SP.logoSombre().then(u => { if (u && theme.actuel() === 'dark') { img.setAttribute('src', u); box.classList.add('nuit'); } });
  }
  /* le titre du film : « SP » orange, « WORK » argenté */
  SP.titre = function (tag, glitch) {
    return h(tag || 'h1', { class: 'sw-titre' + (glitch ? ' sw-glitch' : ''), 'data-t': 'SP WORK', 'aria-label': 'SP WORK' },
      h('span', { class: 'a', 'aria-hidden': 'true', text: 'SP' }), ' ', h('span', { class: 'b', 'aria-hidden': 'true', text: 'WORK' }));
  };
  /* repères d'angle du film (simple décor) ; l'horloge en bas à droite tourne comme le compteur du film */
  const heure = () => new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  SP.hud = function () {
    return h('div', { class: 'sw-hud', 'aria-hidden': 'true' },
      h('i', { class: 'c1' }), h('i', { class: 'c2' }), h('i', { class: 'c3' }), h('i', { class: 'c4' }),
      h('span', { class: 't1', text: 'SP Emballage · Salsini Perraud' }), h('span', { class: 't2', text: 'SP WORK — ' + new Date().getFullYear() }),
      h('span', { class: 't3', text: 'Genas · Saint-Priest' }), h('span', { class: 't4 sw-horloge', text: heure() }));
  };
  setInterval(() => { document.querySelectorAll('.sw-horloge').forEach(e => { e.textContent = heure(); }); }, 1000);

  /* ---------- messages ---------- */
  SP.toast = function (msg, err) {
    const t = h('div', { class: 'toast' + (err ? ' err' : ''), text: msg });
    document.getElementById('sp-toasts').appendChild(t);
    setTimeout(() => t.remove(), err ? 6000 : 3200);
  };

  /* ---------- fenêtres (empilables) ---------- */
  SP.modal = function (opts) {
    const body = h('div', { class: 'sheet-b' });
    const foot = h('div', { class: 'sheet-f' });
    const title = h('h2', { text: opts.titre || '' });
    const closeBtn = h('button', { class: 'iconbtn', type: 'button', 'aria-label': 'Fermer', onclick: () => api.close() }, SP.icon('close'));
    const sheet = h('div', { class: 'sheet' + (opts.large ? ' wide' : ''), role: 'dialog', 'aria-modal': 'true' },
      h('div', { class: 'sheet-h' }, title, closeBtn), body, foot);
    const layer = h('div', { class: 'layer' }, sheet);
    layer.addEventListener('pointerdown', e => { if (e.target === layer && !opts.verrou) api.close(); });
    const onKey = e => { if (e.key === 'Escape' && layer === document.getElementById('sp-layers').lastChild) api.close(); };
    document.addEventListener('keydown', onKey);
    body.append = function () { for (const x of arguments) if (x != null && x !== false) Element.prototype.append.call(body, x); };
    const api = {
      body, foot, sheet,
      setTitle: t => { title.textContent = t; },
      setActions: function () { foot.replaceChildren(); for (const a of arguments) if (a) foot.appendChild(a); foot.style.display = foot.children.length ? '' : 'none'; },
      close: () => { if (!layer.isConnected) return; document.removeEventListener('keydown', onKey); layer.remove(); if (opts.onClose) opts.onClose(); }
    };
    api.setActions();
    document.getElementById('sp-layers').appendChild(layer);
    return api;
  };
  SP.confirm = function (question, okLabel, danger) {
    return new Promise(res => {
      let done = false;
      const m = SP.modal({ titre: 'Confirmer', onClose: () => { if (!done) res(false); } });
      m.body.appendChild(h('p', { text: question, style: 'margin:0' }));
      m.setActions(
        h('button', { class: 'btn', type: 'button', onclick: () => m.close() }, 'Annuler'),
        h('button', { class: 'btn ' + (danger ? 'brand' : 'primary'), type: 'button', onclick: () => { done = true; res(true); m.close(); } }, okLabel || 'Confirmer'));
    });
  };

  /* ---------- stockage partagé (Supabase) avec repli en mémoire pour l'essai ---------- */
  const cfg = window.SP_CONFIG || {};
  const sb = SP.sb = (cfg.url && cfg.cle && window.supabase) ? window.supabase.createClient(cfg.url, cfg.cle) : null;
  const store = SP.store = { mode: sb ? 'partage' : 'local' };
  const COLS = { clients: ['demo'], bls: ['date', 'statut', 'site', 'chauffeur', 'demo'], tournees: ['date', 'site', 'chauffeur'], reglages: [], preuves: ['bl', 'date'], fabrications: ['date', 'site', 'statut'], affaires: ['etat', 'date'] };
  const mem = {}, memSubs = new Set(), live = new Set(), touchT = {};
  let chanN = 0;

  function memColl(c) { return mem[c] || (mem[c] = new Map()); }
  function match(data, where) { return !where || data[where[0]] === where[2]; }
  function entre(data, e) { if (!e) return true; const v = String(data[e[0]] == null ? '' : data[e[0]]); return v >= e[1] && v <= e[2]; }
  function memEmit(coll) { memSubs.forEach(s => { if (s.q.coll === coll) memDeliver(s); }); }
  function memDeliver(s) {
    const out = new Map();
    memColl(s.q.coll).forEach((d, id) => { if (match(d, s.q.where) && entre(d, s.q.entre)) out.set(id, d); });
    s.cb(out, { ok: true });
  }
  function clean(data) { return JSON.parse(JSON.stringify(data)); }
  function toRow(coll, id, data) {
    const r = { id, data, maj: new Date().toISOString() };
    for (const c of COLS[coll] || []) r[c] = c === 'demo' ? !!data[c] : (data[c] == null ? '' : String(data[c]));
    return r;
  }
  async function fetchAll(q) {
    const out = new Map();
    for (let from = 0; ; from += 1000) {
      let r = sb.from(q.coll).select('id,data').order('id').range(from, from + 999);
      if (q.where) r = r.eq(q.where[0], q.where[2]);
      if (q.entre) r = r.gte(q.entre[0], q.entre[1]).lte(q.entre[0], q.entre[2]);
      const res = await r;
      if (res.error) return null;
      res.data.forEach(x => out.set(x.id, x.data));
      if (res.data.length < 1000) break;
    }
    return out;
  }
  function touch(coll) { clearTimeout(touchT[coll]); touchT[coll] = setTimeout(() => live.forEach(s => { if (s.coll === coll) s.load(); }), 250); }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) live.forEach(s => s.load()); });

  /* q = {coll, where:[champ,'==',valeur], entre:[champ,min,max]} ; cb(Map id→données, {ok}) ou cb(null, {erreur}) */
  store.watch = function (q, cb) {
    if (!sb) { const s = { q, cb }; memSubs.add(s); setTimeout(() => { if (memSubs.has(s)) memDeliver(s); }, 0); return () => memSubs.delete(s); }
    let dead = false, t = null, busy = false, again = false;
    const s = { coll: q.coll, load: async () => {
      if (dead) return; if (busy) { again = true; return; }
      busy = true; const m = await fetchAll(q).catch(() => null); busy = false;
      if (dead) return; if (m) cb(m, { ok: true }); else cb(null, { erreur: true });
      if (again) { again = false; s.load(); }
    } };
    live.add(s); s.load();
    const ch = sb.channel('sp-' + q.coll + '-' + (chanN++)).on('postgres_changes', { event: '*', schema: 'public', table: q.coll }, () => { clearTimeout(t); t = setTimeout(s.load, 300); }).subscribe();
    const poll = setInterval(s.load, 90000);
    return () => { dead = true; live.delete(s); clearInterval(poll); clearTimeout(t); try { sb.removeChannel(ch); } catch (e) { /* déjà fermé */ } };
  };

  async function attempt(fn) {
    for (let i = 0; ; i++) {
      let res; try { res = await fn(); } catch (e) { res = { error: { message: 'Failed to fetch' } }; }
      if (res.error && /fetch|network|timeout/i.test(res.error.message || '') && i < 2) { await new Promise(r => setTimeout(r, 800 * (i + 1))); continue; }
      return res;
    }
  }
  function explain(e) {
    if (e && (e.code === '42501' || /row-level security/i.test(e.message || ''))) SP.toast('Action réservée au bureau : votre compte n\'a pas ce droit.', true);
    else if (e && /fetch|network/i.test(e.message || '')) SP.toast('Pas de connexion : la modification n\'a pas été enregistrée. Réessayez.', true);
    else SP.toast('Enregistrement impossible pour l\'instant. Réessayez dans un moment.', true);
  }

  store.newId = function () { return (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : SP.uid(); };
  store.set = async function (coll, id, data, silencieux) {
    const body = clean(data);
    if (!sb) { memColl(coll).set(id, body); memEmit(coll); return true; }
    const res = await attempt(() => sb.from(coll).upsert(toRow(coll, id, body)));
    if (res.error) { if (!silencieux) explain(res.error); return false; }
    touch(coll); return true;
  };
  /* mise à jour d'un document existant (seule écriture permise aux chauffeurs sur les BL) */
  store.update = async function (coll, id, data) {
    const body = clean(data);
    if (!sb) { memColl(coll).set(id, body); memEmit(coll); return true; }
    const row = toRow(coll, id, body); delete row.id;
    const res = await attempt(() => sb.from(coll).update(row).eq('id', id).select('id'));
    if (res.error || !res.data || !res.data.length) { explain(res.error || { code: '42501' }); return false; }
    touch(coll); return true;
  };
  /* création seule (preuves de livraison déposées par les chauffeurs) */
  store.insert = async function (coll, id, data) {
    const body = clean(data);
    if (!sb) { memColl(coll).set(id, body); memEmit(coll); return true; }
    const res = await attempt(() => sb.from(coll).insert(toRow(coll, id, body)));
    if (res.error) { explain(res.error); return false; }
    touch(coll); return true;
  };
  store.remove = async function (coll, id) {
    if (!sb) { memColl(coll).delete(id); memEmit(coll); return true; }
    const res = await attempt(() => sb.from(coll).delete().eq('id', id));
    if (res.error) { explain(res.error); return false; }
    touch(coll); return true;
  };
  store.get = async function (coll, id) {
    if (!sb) return memColl(coll).get(id) || null;
    const res = await attempt(() => sb.from(coll).select('data').eq('id', id).maybeSingle());
    return res.error || !res.data ? null : res.data.data;
  };
  store.query = async function (coll, where) {
    if (!sb) { const out = new Map(); memColl(coll).forEach((d, id) => { if (match(d, where)) out.set(id, d); }); return out; }
    return (await fetchAll({ coll, where }).catch(() => null)) || new Map();
  };
  /* écritures en série avec progression : jobs = [() => Promise<bool>] */
  store.batch = async function (jobs, onProgress) {
    let done = 0, ok = 0, i = 0;
    async function worker() {
      while (i < jobs.length) {
        const j = jobs[i++];
        if (await j()) ok++;
        done++; if (onProgress) onProgress(done, jobs.length);
      }
    }
    await Promise.all([worker(), worker(), worker()]);
    return ok;
  };

  /* ---------- comptes et rôles ---------- */
  const auth = SP.auth = { session: null, profil: null, profils: new Map(), ecoute: new Set() };
  const ESSAI_PROFILS = [
    { id: 'essai-bureau', nom: 'Bureau (essai)', role: 'bureau', site: 'genas', actif: true },
    { id: 'essai-ch1', nom: 'Chauffeur A (essai)', role: 'chauffeur', site: 'genas', actif: true },
    { id: 'essai-ch2', nom: 'Chauffeur B (essai)', role: 'chauffeur', site: 'saint-priest', actif: true }
  ];
  auth.nom = id => { const p = auth.profils.get(id); return p ? (p.nom || p.email || 'Sans nom') : ''; };
  auth.actifs = () => [...auth.profils.values()].filter(p => p.actif).sort((a, b) => (a.role === b.role ? 0 : a.role === 'chauffeur' ? -1 : 1) || String(a.nom).localeCompare(String(b.nom), 'fr'));
  auth.estBureau = () => !!auth.profil && auth.profil.role === 'bureau';
  let offProfils = null;
  async function loadProfils() {
    const res = await sb.from('profils').select('*').order('nom');
    if (res.error) return;
    auth.profils = new Map(res.data.map(p => [p.id, p]));
    const moi = auth.session && auth.profils.get(auth.session.user.id);
    if (moi) { const change = !auth.profil || auth.profil.role !== moi.role || auth.profil.actif !== moi.actif; auth.profil = moi; if (change) { gate(); return; } renderStatus(); }
    auth.ecoute.forEach(f => f());
  }
  auth.majProfil = async function (id, patch) {
    if (!sb) { Object.assign(auth.profils.get(id), patch); auth.ecoute.forEach(f => f()); return true; }
    const res = await sb.from('profils').update(patch).eq('id', id).select('id');
    if (res.error || !res.data.length) { explain(res.error || { code: '42501' }); return false; }
    await loadProfils(); return true;
  };
  async function onSession(sess) {
    const avant = auth.session && auth.session.user.id, apres = sess && sess.user.id;
    auth.session = sess;
    if (avant === apres && auth.profil) return;
    if (offProfils) { offProfils(); offProfils = null; }
    auth.profil = null; auth.profils = new Map();
    if (sess) {
      for (let i = 0; i < 4 && !auth.profil; i++) {
        const res = await sb.from('profils').select('*').eq('id', sess.user.id).maybeSingle();
        if (res.data) auth.profil = res.data; else await new Promise(r => setTimeout(r, 600));
      }
      if (auth.profil && auth.profil.actif) {
        await loadProfils();
        let t = null;
        const ch = sb.channel('sp-profils').on('postgres_changes', { event: '*', schema: 'public', table: 'profils' }, () => { clearTimeout(t); t = setTimeout(loadProfils, 300); }).subscribe();
        offProfils = () => { try { sb.removeChannel(ch); } catch (e) { /* fermé */ } };
      }
    }
    gate();
  }
  auth.deconnexion = async function () { if (sb) await sb.auth.signOut(); };

  function renderStatus() {
    const el = document.getElementById('sp-status');
    if (!el) return;
    el.replaceChildren();
    const nuit = theme.actuel() === 'dark', lib = nuit ? 'Passer en mode jour' : 'Passer en mode nuit';
    const bascule = h('button', { class: 'sw-theme', type: 'button', title: lib, 'aria-label': lib, onclick: () => theme.basculer() }, SP.icon(nuit ? 'sun' : 'moon'));
    if (!sb) { el.className = 'local'; el.append(h('span', { class: 'dot' }), h('span', { class: 'lbl', text: 'Essai sans enregistrement' }), bascule); return; }
    el.className = '';
    if (auth.profil) {
      const nom = auth.profil.nom || auth.profil.email || '';
      const initiales = nom.split(/[\s.@_-]+/).filter(Boolean).slice(0, 2).map(m => m.charAt(0).toUpperCase()).join('');
      el.append(bascule, h('span', { class: 'sw-avatar', 'aria-hidden': 'true', text: initiales || 'SP' }), h('span', { class: 'lbl', text: nom }),
        h('button', { class: 'btn sm', type: 'button', style: 'min-height:30px;background:transparent;color:inherit;border-color:rgba(255,255,255,.45)', onclick: () => auth.deconnexion() }, 'Quitter'));
    }
  }

  /* la carte titre du film sert de décor aux écrans de connexion et d'attente : halo, sol quadrillé, repères d'angle */
  function scene(carte) {
    const marque = h('img', { class: 'sw-marque', alt: 'SP Emballage', style: 'display:none' });
    SP.logoSombre().then(u => { if (u) { marque.src = u; marque.style.display = ''; } });
    return h('div', { class: 'sw-scene' },
      h('div', { class: 'sw-sol', 'aria-hidden': 'true' }), SP.hud(),
      h('div', { class: 'sw-bloc' },
        marque,
        h('p', { class: 'sw-etiquette', text: 'Notre application interne' }),
        SP.titre('h1', true),
        h('div', { class: 'sw-filet', 'aria-hidden': 'true' }),
        h('p', { class: 'sw-accroche', text: 'Les outils du quotidien de SP Emballage.' })),
      carte,
      h('p', { class: 'sw-pied', text: 'Caisserie · Emballage · Logistique · Livraison connectée' }));
  }
  function ecranConnexion(main) {
    let creer = false;
    const box = h('div', { class: 'sw-carte' });
    function draw(msg) {
      const email = h('input', { class: 'input', id: 'cx-email', type: 'email', autocomplete: 'username', inputmode: 'email' });
      const mdp = h('input', { class: 'input', id: 'cx-mdp', type: 'password', autocomplete: creer ? 'new-password' : 'current-password' });
      const nom = h('input', { class: 'input', id: 'cx-nom', autocomplete: 'name' });
      const btn = h('button', { class: 'btn primary', type: 'submit' }, creer ? 'Créer mon compte' : 'Se connecter');
      const form = h('form', { class: 'stack', onsubmit: async e => {
        e.preventDefault();
        if (!email.value.trim() || mdp.value.length < 8) { draw('Indiquez votre e-mail et un mot de passe d\'au moins 8 caractères.'); return; }
        if (creer && !nom.value.trim()) { draw('Indiquez votre prénom et votre nom.'); return; }
        btn.disabled = true;
        const res = creer
          ? await sb.auth.signUp({ email: email.value.trim(), password: mdp.value, options: { data: { nom: nom.value.trim() } } })
          : await sb.auth.signInWithPassword({ email: email.value.trim(), password: mdp.value });
        if (res.error) draw(/invalid login/i.test(res.error.message) ? 'E-mail ou mot de passe incorrect.' : /already registered/i.test(res.error.message) ? 'Un compte existe déjà avec cet e-mail : connectez-vous.' : /confirm/i.test(res.error.message) ? 'Votre e-mail n\'est pas encore confirmé : ouvrez le message reçu.' : 'Connexion impossible : ' + res.error.message);
        else if (creer && !res.data.session) { creer = false; draw('Compte créé. Si un e-mail de confirmation vous a été envoyé, ouvrez-le, puis connectez-vous ici.'); }
      } },
        creer ? h('label', { class: 'field' }, h('span', { text: 'Prénom et nom' }), nom) : null,
        h('label', { class: 'field' }, h('span', { text: 'E-mail' }), email),
        h('label', { class: 'field' }, h('span', { text: 'Mot de passe' }), mdp),
        btn);
      box.replaceChildren(...[h('h2', { text: creer ? 'Créer mon compte' : 'Connexion', style: 'font-size:1.4rem' }),
        msg ? h('div', { class: 'notice', text: msg }) : null, form,
        h('button', { class: 'btn ghost', type: 'button', onclick: () => { creer = !creer; draw(); } }, creer ? 'J\'ai déjà un compte' : 'Première visite : créer mon compte'),
        creer ? h('div', { class: 'small muted', text: 'Après la création, un responsable doit activer votre compte avant le premier accès.' }) : null].filter(Boolean));
    }
    draw(); main.appendChild(scene(box));
  }
  function ecranAttente(main) {
    main.appendChild(scene(h('div', { class: 'sw-carte', style: 'max-width:460px' },
      h('h2', { text: 'Compte en attente d\'activation', style: 'font-size:1.4rem' }),
      h('p', { style: 'margin:0', text: 'Votre compte est créé. Un responsable doit l\'activer dans SP WORK (Livraison > Réglages > Utilisateurs). Revenez ensuite sur cette page.' }),
      h('div', { class: 'row' },
        h('button', { class: 'btn primary', type: 'button', onclick: async () => { const s = auth.session; auth.profil = null; auth.session = null; await onSession(s); } }, 'Vérifier à nouveau'),
        h('button', { class: 'btn', type: 'button', onclick: () => auth.deconnexion() }, 'Changer de compte')))));
  }

  /* ---------- import de fichiers Excel / CSV ---------- */
  function loadScript(src) {
    return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('script')); document.head.appendChild(s); });
  }
  function parseCSV(text) {
    const first = text.split(/\r?\n/, 1)[0] || '';
    const count = c => first.split(c).length - 1;
    const delim = count('\t') >= count(';') && count('\t') >= count(',') && count('\t') > 0 ? '\t' : (count(';') >= count(',') ? ';' : ',');
    const rows = []; let row = [], cur = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (q) { if (ch === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; }
      else if (ch === '"' && cur === '') q = true;
      else if (ch === delim) { row.push(cur); cur = ''; }
      else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cur); cur = ''; rows.push(row); row = []; }
      else cur += ch;
    }
    if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
    return rows;
  }
  function cellText(v) {
    if (v == null) return '';
    if (v instanceof Date) return SP.isoDate(new Date(v.getTime() + 2 * 3600 * 1000));
    return String(v).trim();
  }
  async function readTable(file) {
    const buf = await file.arrayBuffer();
    if (/\.(xlsx|xlsm|xls|ods)$/i.test(file.name)) {
      if (!window.XLSX) await loadScript('https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js');
      const wb = window.XLSX.read(buf, { type: 'array', cellDates: true });
      const ws = wb.Sheets[wb.SheetNames[0]];
      return window.XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '' });
    }
    let text;
    try { text = new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch (e) { text = new TextDecoder('windows-1252').decode(buf); }
    return parseCSV(text.replace(/^﻿/, ''));
  }
  SP.parseDate = function (s) {
    s = String(s || '').trim(); let m;
    if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) return m[1] + '-' + m[2].padStart(2, '0') + '-' + m[3].padStart(2, '0');
    if ((m = s.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})/))) { const y = m[3].length === 2 ? '20' + m[3] : m[3]; return y + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0'); }
    return '';
  };

  /* opts : {titre, aide, champs:[{id,label,requis,alias:[]}], resume(lignes) → texte, onValide(lignes, modal) } */
  SP.importer = function (opts) {
    const m = SP.modal({ titre: opts.titre, large: true });
    let table = null, mapping = {};
    const zone = h('div', { class: 'stack' });
    const fileIn = h('input', { type: 'file', id: 'imp-file', class: 'input', accept: '.xlsx,.xls,.xlsm,.ods,.csv,.txt,.tsv' });
    const paste = h('textarea', { class: 'input', id: 'imp-paste', placeholder: 'Ou collez ici des lignes copiées depuis Excel (avec la ligne de titres)' });
    m.body.append(
      h('div', { class: 'notice info', text: opts.aide }),
      h('label', { class: 'field' }, h('span', { text: 'Fichier Excel ou CSV' }), fileIn),
      h('label', { class: 'field' }, h('span', { text: 'Copier-coller' }), paste),
      zone);
    fileIn.addEventListener('change', async () => {
      const f = fileIn.files[0]; if (!f) return;
      try { setTable(await readTable(f)); } catch (e) { SP.toast('Fichier illisible. Essayez un export .xlsx ou .csv.', true); }
    });
    let pt = null;
    paste.addEventListener('input', () => { clearTimeout(pt); pt = setTimeout(() => { if (paste.value.trim()) setTable(parseCSV(paste.value)); }, 350); });

    function setTable(rows) {
      rows = rows.map(r => r.map(cellText)).filter(r => r.some(c => c !== ''));
      if (rows.length < 2) { table = null; zone.replaceChildren(h('div', { class: 'notice', text: 'Il faut une ligne de titres puis au moins une ligne de données.' })); m.setActions(); return; }
      table = rows; mapping = {};
      const heads = rows[0].map(SP.norm);
      const pris = new Set();
      const exact = a => a.charAt(0) === '=';
      for (const c of opts.champs) {
        let idx = -1;
        for (const a of [c.label].concat(c.alias || [])) { const na = SP.norm(a); idx = heads.findIndex((x, i) => !pris.has(i) && x === na); if (idx >= 0) break; }
        if (idx >= 0) pris.add(idx);
        mapping[c.id] = idx;
      }
      for (const c of opts.champs) {
        if (mapping[c.id] >= 0) continue;
        let idx = -1;
        for (const a of (c.alias || [])) { if (exact(a)) continue; const na = SP.norm(a); idx = heads.findIndex((x, i) => !pris.has(i) && x && x.indexOf(na) >= 0); if (idx >= 0) break; }
        if (idx >= 0) pris.add(idx);
        mapping[c.id] = idx;
      }
      draw();
    }
    function lignes() {
      return table.slice(1).map(r => { const o = {}; for (const c of opts.champs) o[c.id] = mapping[c.id] >= 0 ? (r[mapping[c.id]] || '') : ''; return o; });
    }
    function draw() {
      const grid = h('div', { class: 'fgrid' });
      for (const c of opts.champs) {
        const sel = h('select', { class: 'input', id: 'imp-map-' + c.id, onchange: () => { mapping[c.id] = Number(sel.value); draw(); } },
          h('option', { value: '-1', text: c.requis ? 'À choisir' : 'Absent du fichier' }),
          table[0].map((t, i) => h('option', { value: String(i), text: t || ('Colonne ' + (i + 1)), selected: mapping[c.id] === i })));
        grid.appendChild(h('label', { class: 'field' }, h('span', { text: c.label + (c.requis ? ' *' : '') }), sel));
      }
      const manque = opts.champs.filter(c => c.requis && !(mapping[c.id] >= 0));
      const rows = lignes();
      const prev = h('div', { class: 'prev' }, h('table', null,
        h('tr', null, opts.champs.filter(c => mapping[c.id] >= 0).map(c => h('th', { text: c.label }))),
        rows.slice(0, 4).map(r => h('tr', null, opts.champs.filter(c => mapping[c.id] >= 0).map(c => h('td', { text: r[c.id] }))))));
      zone.replaceChildren(
        h('h3', { text: 'Correspondance des colonnes' }), grid,
        h('div', { class: 'small muted', text: 'Aperçu des premières lignes' }), prev,
        manque.length ? h('div', { class: 'notice', text: 'Colonne obligatoire à indiquer : ' + manque.map(c => c.label).join(', ') })
          : h('div', { class: 'notice info', text: opts.resume ? opts.resume(rows) : rows.length + ' lignes prêtes à importer.' }));
      m.setActions(
        h('button', { class: 'btn', type: 'button', onclick: () => m.close() }, 'Annuler'),
        h('button', { class: 'btn primary', type: 'button', disabled: manque.length > 0, onclick: () => run(rows) }, 'Importer ' + rows.length + ' lignes'));
    }
    async function run(rows) {
      const fill = h('i'); const txt = h('div', { class: 'small muted', text: 'Préparation…' });
      m.body.replaceChildren(h('div', { class: 'bar' }, fill), txt); m.setActions();
      const res = await opts.onValide(rows, (d, t) => { fill.style.width = Math.round(100 * d / Math.max(1, t)) + '%'; txt.textContent = d + ' / ' + t + ' enregistrés'; });
      m.body.replaceChildren(h('div', { class: 'notice info', text: res || 'Import terminé.' }));
      m.setActions(h('button', { class: 'btn primary', type: 'button', onclick: () => m.close() }, 'Fermer'));
    }
  };

  /* ---------- navigation ---------- */
  SP.registerApp = function (app) { SP.apps.push(app); };
  let unmount = null;
  SP.go = function (id) { if (location.hash !== '#' + id) location.hash = id; else route(); };
  function clear() {
    if (unmount) { try { unmount(); } catch (e) { /* rien */ } unmount = null; }
    document.getElementById('sp-layers').replaceChildren();
    const main = document.getElementById('sp-main'); main.replaceChildren(); main.removeAttribute('data-app'); return main;
  }
  /* à chaque changement d'écran : la ligne laser de la barre du haut se retrace et le contenu entre en fondu */
  function passage() { const r = document.getElementById('sp-root'); r.classList.remove('sw-passe'); void r.offsetWidth; r.classList.add('sw-passe'); }
  /* la barre des applications, à gauche sur grand écran : on passe d'une app à l'autre sans repasser par l'accueil.
     Absente de l'accueil (les apps y sont déjà toutes), des écrans de connexion et chez les chauffeurs, qui n'ont que leur tournée. */
  function barreApps(actuelle) {
    const racine = document.getElementById('sp-root'), main = document.getElementById('sp-main');
    let rail = document.getElementById('sp-rail');
    const utile = !!actuelle && actuelle !== 'accueil' && auth.estBureau();
    racine.classList.toggle('ck-rail', utile);
    if (!utile) { if (rail) rail.replaceChildren(); return; }
    if (!rail) { rail = h('nav', { id: 'sp-rail', 'aria-label': 'Applications' }); racine.insertBefore(rail, main); }
    rail.replaceChildren(
      h('button', { class: 'ck-maison', type: 'button', title: 'Accueil', 'aria-label': 'Accueil SP WORK', onclick: () => SP.go('accueil') }, 'SP'),
      ...SP.apps.filter(a => a.id !== 'accueil' && a.mount).map(a =>
        h('button', { type: 'button', title: a.nom, 'aria-label': a.nom, 'aria-current': a.id === actuelle ? 'page' : null, onclick: () => SP.go(a.id) }, SP.icon(a.icone || 'box'))));
  }
  function route() {
    if (sb &&!(auth.profil && auth.profil.actif)) return;
    let id = (location.hash || '').replace(/^#/, '');
    if (!auth.estBureau()) id = 'ma-tournee';
    const app = SP.apps.find(a => a.id === id && a.mount) || SP.apps.find(a => a.id === 'accueil');
    const main = clear();
    main.setAttribute('data-app', app.id);
    barreApps(app.id);
    document.getElementById('sp-title').textContent = app.id === 'accueil' ? '' : app.nom;
    passage();
    unmount = app.mount(main) || null;
  }
  /* choisit l'écran selon la session : connexion, attente d'activation, ou l'application */
  function gate() {
    const racine = document.getElementById('sp-root');
    if (sb && !(auth.session && auth.profil && auth.profil.actif)) {
      racine.classList.add('sw-nu'); theme.poser('dark', true); renderStatus(); // plein écran, toujours en nuit : la carte titre du film
      document.getElementById('sp-title').textContent = '';
      barreApps('');
      if (!auth.session) ecranConnexion(clear()); else ecranAttente(clear());
      return;
    }
    racine.classList.remove('sw-nu'); theme.appliquer(); renderStatus();
    route();
  }
  SP.start = async function () {
    majLogo();
    document.getElementById('sp-home').addEventListener('click', () => SP.go(auth.estBureau() ? 'accueil' : 'ma-tournee'));
    window.addEventListener('hashchange', route);
    if (!sb) { auth.profils = new Map(ESSAI_PROFILS.map(p => [p.id, p])); auth.profil = ESSAI_PROFILS[0]; gate(); return; }
    document.getElementById('sp-main').appendChild(h('div', { class: 'empty', text: 'Connexion…' }));
    let sess = null;
    try { sess = (await sb.auth.getSession()).data.session; } catch (e) { sess = null; }
    await onSession(sess); if (!sess) gate();
    sb.auth.onAuthStateChange((ev, s) => { if (ev === 'SIGNED_IN' || ev === 'SIGNED_OUT' || ev === 'USER_UPDATED') setTimeout(() => onSession(s), 0); else if (s) auth.session = s; });
  };
})();
