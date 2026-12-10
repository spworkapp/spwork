/* SP WORK : app Commercial. Chaque affaire avance d'étape en étape (piste, chiffrage, devis envoyé, négociation) et garde toujours
   une prochaine action datée ; les affaires gagnées forment le carnet de commandes et partent au Planning.
   Données : collection « affaires » (une fiche par affaire, avec son devis et son journal) ; clients et prospects sont les fiches
   « clients » déjà partagées avec Livraison.
   Idées reprises des outils du marché : colonnes par étape et couleur de la prochaine action (Odoo, Pipedrive), prochaine action
   obligatoire et liste « à faire » (noCRM), fil des échanges (HubSpot), devis en attente ou expirés et relance (Sellsy, Axonaut),
   commande qui conclut l'affaire (Axelor, Dolibarr). Laissé de côté exprès : pistes séparées des affaires, score prédictif, statuts en double des étapes. */
(function () {
  'use strict';
  const SP = window.SP, h = SP.h, store = SP.store;

  /* ---------- référentiels ---------- */
  const SITES = { 'genas': 'Genas', 'saint-priest': 'Saint-Priest' };
  /* p : chance de gagner, en %, qui sert au montant « pondéré » du pipeline (valeurs d'usage chez Sellsy, Dolibarr et HubSpot) */
  const ETAPES = [
    { id: 'piste', nom: 'Premier contact', bref: 'Contact', aide: 'Demande reçue ou prospect à qualifier', p: 10 },
    { id: 'chiffrage', nom: 'Chiffrage', bref: 'Chiffrage', aide: 'Devis à préparer', p: 20 },
    { id: 'devis', nom: 'Devis envoyé', bref: 'Devis', aide: 'Réponse du client attendue', p: 40 },
    { id: 'negociation', nom: 'Négociation', bref: 'Négo', aide: 'Relances et derniers ajustements avant la décision', p: 60 }
  ];
  const NOM = { gagnee: 'Gagnée', perdue: 'Perdue' }, PROBA = { gagnee: 100, perdue: 0 };
  ETAPES.forEach(e => { NOM[e.id] = e.nom; PROBA[e.id] = e.p; });
  const ACTIONS = { appel: ['Appeler', 'phone'], email: ['Écrire', 'mail'], visite: ['Rendre visite', 'pin'], relance: ['Relancer le devis', 'clock'], tache: ['À faire', 'check'] };
  const FAIT = { appel: 'Appel', email: 'E-mail', visite: 'Visite', relance: 'Relance du devis', tache: 'Fait', note: 'Note', etape: 'Étape', creation: 'Création', gagnee: 'Gagnée', perdue: 'Perdue', fab: 'Planning', livree: 'Livraison', reprise: 'Reprise' };
  const MOTIFS = ['Prix', 'Délai', 'Concurrent retenu', 'Projet abandonné ou reporté', 'Sans réponse du client', 'Hors de notre savoir-faire', 'Autre'];
  const ORIGINES = ['Client existant', 'Appel ou e-mail entrant', 'Site internet', 'Recommandation', 'Prospection', 'Salon', 'Autre'];
  const DORT = 14;     // jours sans rien noter ni rien de prévu : l'affaire « dort »
  const VALIDITE = 30; // durée de validité d'un devis, en jours
  const RELANCE = 7;   // première relance d'un devis envoyé, en jours
  const ONGLETS = [['pipeline', 'Pipeline', 'kanban'], ['afaire', 'À faire', 'check'], ['devis', 'Devis', 'doc'], ['carnet', 'Carnet', 'clipboard'], ['clients', 'Clients', 'users'], ['chiffres', 'Chiffres', 'chart']];

  const prefs = { get(k, d) { try { return localStorage.getItem('spwork.' + k) || d; } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem('spwork.' + k, v); } catch (e) { /* sans mémoire locale */ } } };
  const mq = window.matchMedia('(min-width: 900px)');

  let S = null;      // état de l'app montée
  let glisse = null; // carte en cours de déplacement à la souris

  /* ---------- petits outils ---------- */
  const versDate = iso => { const p = String(iso).split('-').map(Number); return new Date(p[0], p[1] - 1, p[2]); };
  const ecart = (a, b) => Math.round((versDate(b) - versDate(a)) / 86400000); // nombre de jours de a à b
  const court = iso => SP.frDate(iso, true).replace(/\.$/, '');
  const ouvre = iso => { const j = versDate(iso).getDay(); return j === 6 ? SP.addDays(iso, 2) : j === 0 ? SP.addDays(iso, 1) : iso; };
  const dans = n => ouvre(SP.addDays(SP.today(), n)); // dans n jours, reporté au lundi si cela tombe un week-end
  const euro = n => SP.fmt(Math.round(Number(n) || 0)) + ' €';
  const kEuro = n => { n = Number(n) || 0; return Math.abs(n) >= 10000 ? SP.fmt(n / 1000, Math.abs(n) >= 100000 ? 0 : 1) + ' k€' : euro(n); };
  const pct = (a, b) => b ? Math.round(100 * a / b) : 0;
  const nombre = v => {
    let s = String(v == null ? '' : v).replace(/\s/g, '');
    if (s.indexOf(',') >= 0 && s.indexOf('.') >= 0) s = s.replace(/\./g, ''); // 1.250,50
    const n = parseFloat(s.replace(',', '.').replace(/[^0-9.-]/g, ''));
    return isFinite(n) ? n : 0;
  };
  const moi = () => (SP.auth.profil ? SP.auth.profil.nom || SP.auth.profil.email || '' : '');
  const quand = iso => { const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }).replace('.', '') + ' · ' + d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }); };
  const montant = a => Number(a.montant) || 0;
  const somme = l => l.reduce((s, a) => s + montant(a), 0);

  /* ---------- données dérivées ---------- */
  /* état rangé en colonne dans la base : « ouverte » (dans le pipeline), « commande » (gagnée, à livrer), « soldee » (livrée), « perdue » */
  const etatDe = a => a.etape === 'gagnee' ? (a.soldee ? 'soldee' : 'commande') : a.etape === 'perdue' ? 'perdue' : 'ouverte';
  /* date de référence : la création tant que l'affaire est ouverte, la conclusion ensuite */
  const dateDe = a => (a.etape === 'gagnee' || a.etape === 'perdue') ? (a.clos || SP.today()) : (String(a.creeLe || '').slice(0, 10) || SP.today());
  function toutes() { const m = new Map(); [S.histo, S.commandes, S.ouvertes].forEach(src => src.forEach((a, id) => m.set(id, a))); return m; }
  const liste = () => [...toutes()].map(e => Object.assign({ id: e[0] }, e[1]));
  function visibles(l) {
    const f = SP.norm(S.filtre), id = SP.auth.profil ? SP.auth.profil.id : '';
    return l.filter(a => (S.qui !== 'moi' || a.resp === id) && (!f || SP.norm([a.client, a.titre, a.contact, a.devis && a.devis.numero, a.commande && a.commande.numero].join(' ')).indexOf(f) >= 0));
  }
  /* la prochaine action d'une affaire ouverte : [classe, libellé, rang] (0 à planifier, 1 en retard, 2 aujourd'hui, 3 à venir) */
  function etatAction(a) {
    const n = a.prochaine, auj = SP.today();
    if (!n || !n.date) return ['crit', 'Action à planifier', 0];
    const lib = (ACTIONS[n.type] || ACTIONS.tache)[0];
    if (n.date < auj) return ['crit', lib + ' · retard ' + ecart(n.date, auj) + ' j', 1];
    if (n.date === auj) return ['warn', lib + ' · aujourd\'hui', 2];
    return ['ok', lib + ' · ' + court(n.date), 3];
  }
  function dernierMouvement(a) { const j = a.journal || []; return String(j.length ? j[j.length - 1].q : a.creeLe || a.maj || '').slice(0, 10) || SP.today(); }
  const sommeil = a => Math.max(0, ecart(dernierMouvement(a), SP.today()));
  function trier(l) {
    return l.sort((a, b) => { const x = etatAction(a), y = etatAction(b);
      return (x[2] - y[2]) || String((a.prochaine || {}).date || '').localeCompare(String((b.prochaine || {}).date || '')) || (montant(b) - montant(a)); });
  }
  /* où en est une commande : [classe, libellé, rang] (0 à envoyer au Planning, 1 au planning, 2 en fabrication, 3 fabriquée, 4 livrée) */
  function etatCommande(a) {
    if (a.soldee) return ['ok', 'Livrée', 4];
    const ids = (a.fabs || []).filter(f => S.fabsVues.get(f) !== null);
    if (!ids.length) return ['crit', 'À envoyer au Planning', 0];
    if (ids.some(f => S.fabs['en-cours'].has(f))) return ['warn', 'En fabrication', 2];
    if (ids.some(f => S.fabs['a-lancer'].has(f) || !S.fabsVues.has(f))) return ['neutral', 'Au planning', 1];
    return ['ok', 'Fabriquée', 3];
  }
  function trouverClient(nom) {
    const n = SP.norm(nom || '');
    if (!n) return null;
    for (const [id, c] of S.clients) if (SP.norm(c.nom || '') === n) return Object.assign({ id }, c);
    return null;
  }
  /* par client : chiffre gagné sur la période chargée, pipeline en cours, dernier échange et prochaine action */
  function chiffresClients() {
    const m = new Map(), vide = () => ({ ca: 0, pipe: 0, gagnees: 0, perdues: 0, dernier: '', prochaine: '', l: [] });
    liste().forEach(a => {
      const k = a.clientId || 'nom:' + SP.norm(a.client);
      if (!m.has(k)) m.set(k, vide());
      const f = m.get(k); f.l.push(a);
      if (a.etape === 'gagnee') { if (String(a.clos || '') >= S.debut) { f.gagnees++; f.ca += montant(a); } }
      else if (a.etape === 'perdue') f.perdues++;
      else { f.pipe += montant(a); const p = a.prochaine && a.prochaine.date; if (p && (!f.prochaine || p < f.prochaine)) f.prochaine = p; }
      const d = dernierMouvement(a); if (d > f.dernier) f.dernier = d;
    });
    return m;
  }

  /* ---------- écritures ---------- */
  function noter(a, t, x) { a.journal = (a.journal || []).concat([{ q: new Date().toISOString(), t, x: x || '', p: moi() }]); return a; }
  /* tient les trois listes à jour sans attendre le retour de la base */
  function ranger(id, d) {
    S.ouvertes = new Map(S.ouvertes); S.commandes = new Map(S.commandes); S.histo = new Map(S.histo);
    S.ouvertes.delete(id); S.commandes.delete(id); S.histo.delete(id);
    if (!d) return;
    if (d.etat === 'ouverte') S.ouvertes.set(id, d); else if (d.etat === 'commande') S.commandes.set(id, d);
    if (d.date >= S.debut) S.histo.set(id, d);
  }
  async function enregistrer(id, a) {
    const d = Object.assign({}, a); delete d.id;
    d.etat = etatDe(d); d.date = dateDe(d); d.maj = new Date().toISOString();
    const ok = await store.set('affaires', id, d);
    if (ok && S) { ranger(id, d); dessiner(); }
    return ok;
  }
  /* la fiche client d'une affaire : retrouvée par son nom, sinon créée comme prospect */
  async function clientPour(nom) {
    const c = trouverClient(nom);
    if (c) return c;
    const id = store.newId(), d = { nom: String(nom).trim(), code: '', points: [], type: 'prospect', maj: new Date().toISOString() };
    if (!await store.set('clients', id, d)) return null;
    if (S) S.clients = new Map(S.clients).set(id, d);
    return Object.assign({ id }, d);
  }
  async function devenirClient(id) {
    const c = S && S.clients.get(id);
    if (!c || c.type !== 'prospect') return;
    const d = Object.assign({}, c, { type: 'client', maj: new Date().toISOString() });
    if (await store.set('clients', id, d, true) && S) S.clients = new Map(S.clients).set(id, d);
  }
  async function changerEtape(id, etape) {
    const a = toutes().get(id);
    if (!a || a.etape === etape) return;
    if (etape === 'gagnee') { gagner(id); return; }
    if (etape === 'perdue') { perdre(id); return; }
    const auj = SP.today(), d = noter(Object.assign({}, a, { etape, soldee: false }), 'etape', NOM[a.etape] + ' → ' + NOM[etape]);
    delete d.clos; delete d.motif;
    if (etape === 'devis') { // le devis part : on date l'envoi, la validité, et la première relance si rien n'est prévu
      d.devis = Object.assign({ numero: '' }, d.devis); if (!d.devis.date) d.devis.date = auj; if (!d.devis.validite) d.devis.validite = SP.addDays(d.devis.date, VALIDITE);
      if (!d.prochaine || d.prochaine.type !== 'relance' || !d.prochaine.date || d.prochaine.date <= auj) d.prochaine = { type: 'relance', date: dans(RELANCE), note: '' };
    }
    if (!d.prochaine || !d.prochaine.date) d.prochaine = { type: 'appel', date: dans(2), note: '' }; // une affaire rouverte retrouve une action
    if (await enregistrer(id, d)) SP.toast((a.client || 'Affaire') + ' : ' + NOM[etape].toLowerCase() + '.');
  }
  /* les fabrications d'une commande ont toutes quitté l'atelier : si elles sont terminées et livrées, la commande est soldée */
  function synchroniser() {
    if (!S || !S.charge.c || !S.charge.f1 || !S.charge.f2) return;
    const st = S;
    st.commandes.forEach((a, id) => {
      const ids = a.fabs || [];
      if (a.soldee || !ids.length || ids.some(f => st.fabs['a-lancer'].has(f) || st.fabs['en-cours'].has(f))) return;
      const cle = id + ':' + ids.join(',');
      if (st.verifs.has(cle)) return;
      st.verifs.add(cle);
      Promise.all(ids.map(f => store.get('fabrications', f))).then(async docs => {
        if (S !== st) return;
        docs.forEach((d, i) => st.fabsVues.set(ids[i], d || null));
        const vivants = docs.filter(Boolean);
        const livres = await Promise.all(vivants.map(async d => { if (d.statut !== 'termine' || !d.bl) return false; const b = await store.get('bls', d.bl.id); return !!b && b.statut === 'livre'; }));
        if (S !== st) return;
        const cur = st.commandes.get(id);
        if (cur && !cur.soldee && vivants.length && livres.every(Boolean))
          await enregistrer(id, noter(Object.assign({}, cur, { soldee: true, soldeeLe: SP.today() }), 'livree', 'Fabrication terminée et BL livré : commande soldée.'));
        else { setTimeout(() => st.verifs.delete(cle), 60000); dessiner(); }
      });
    });
  }

  /* ---------- écran ---------- */
  function mount(main) {
    const d0 = versDate(SP.today());
    S = { tab: prefs.get('co.tab', 'pipeline'), filtre: '', qui: prefs.get('co.qui', 'tous'), etape: prefs.get('co.etape', 'piste'), quels: 'cours', genre: 'tous', plus: '', tableau: false, large: mq.matches,
      debut: SP.isoDate(new Date(d0.getFullYear() - 1, d0.getMonth(), 1)), // historique chargé : douze mois pleins et le mois en cours
      clients: new Map(), ouvertes: new Map(), commandes: new Map(), histo: new Map(), fabs: { 'a-lancer': new Map(), 'en-cours': new Map() }, fabsVues: new Map(), verifs: new Set(),
      charge: { o: false, c: false, h: false, f1: false, f2: false }, panne: false, subs: [] };
    if (!ONGLETS.some(o => o[0] === S.tab)) S.tab = 'pipeline';
    if (!ETAPES.some(e => e.id === S.etape)) S.etape = 'piste';
    const st = S;
    const cherche = h('input', { class: 'input co-cherche', type: 'search', id: 'co-cherche', placeholder: 'Client, affaire, n° de devis…', 'aria-label': 'Rechercher dans les affaires', oninput: () => { S.filtre = cherche.value; dessiner(); } });
    const seg = h('div', { class: 'seg', role: 'group', 'aria-label': 'Affaires affichées' }, [['tous', 'Toutes'], ['moi', 'Les miennes']].map(o =>
      h('button', { type: 'button', 'data-qui': o[0], onclick: () => { S.qui = o[0]; prefs.set('co.qui', o[0]); dessiner(); } }, o[1])));
    const bar = h('div', { class: 'lv-bar' }, cherche, h('span', { class: 'grow' }), seg,
      h('button', { class: 'iconbtn', type: 'button', title: 'Importer des prospects, des devis ou des exemples', 'aria-label': 'Importer', onclick: outils }, SP.icon('upload')),
      h('button', { class: 'btn sm primary', type: 'button', onclick: () => ficheAffaire(null) }, SP.icon('plus'), 'Affaire'));
    const body = h('div', { class: 'lv-body' });
    const tabs = h('div', { class: 'lv-tabs co-tabs', role: 'tablist' }, ONGLETS.map(t =>
      h('button', { type: 'button', role: 'tab', 'data-tab': t[0], onclick: () => { S.tab = t[0]; prefs.set('co.tab', t[0]); body.scrollTop = 0; dessiner(); } },
        SP.icon(t[2]), h('span', { text: t[1] }), t[0] === 'afaire' ? h('i', { class: 'co-badge num' }) : null)));
    main.appendChild(h('div', { class: 'lv co' }, bar, body, tabs));
    S.el = { body, tabs, seg };

    S.subs.push(store.watch({ coll: 'clients' }, m => { if (m && S === st) { st.clients = m; dessiner(); } }));
    S.subs.push(store.watch({ coll: 'affaires', where: ['etat', '==', 'ouverte'] }, m => { if (S !== st) return; if (m) { st.ouvertes = m; st.panne = false; } else st.panne = true; st.charge.o = true; dessiner(); }));
    S.subs.push(store.watch({ coll: 'affaires', where: ['etat', '==', 'commande'] }, m => { if (S !== st) return; if (m) st.commandes = m; st.charge.c = true; synchroniser(); dessiner(); }));
    S.subs.push(store.watch({ coll: 'affaires', entre: ['date', st.debut, '9999-12-31'] }, m => { if (S !== st) return; if (m) st.histo = m; st.charge.h = true; dessiner(); }));
    S.subs.push(store.watch({ coll: 'fabrications', where: ['statut', '==', 'a-lancer'] }, m => { if (S !== st) return; if (m) st.fabs['a-lancer'] = m; st.charge.f1 = true; synchroniser(); dessiner(); }));
    S.subs.push(store.watch({ coll: 'fabrications', where: ['statut', '==', 'en-cours'] }, m => { if (S !== st) return; if (m) st.fabs['en-cours'] = m; st.charge.f2 = true; synchroniser(); dessiner(); }));
    const surLargeur = () => { if (S === st) { st.large = mq.matches; dessiner(); } };
    if (mq.addEventListener) mq.addEventListener('change', surLargeur); else mq.addListener(surLargeur);
    S.subs.push(() => { if (mq.removeEventListener) mq.removeEventListener('change', surLargeur); else mq.removeListener(surLargeur); });
    dessiner();
    return () => { st.subs.forEach(f => f()); document.body.classList.remove('co-glisse'); if (S === st) S = null; };
  }

  const VUES = { pipeline: vuePipeline, afaire: vueAFaire, devis: vueDevis, carnet: vueCarnet, clients: vueClients, chiffres: vueChiffres };
  let retard = 0; // un seul dessin par image, même si plusieurs listes arrivent en même temps
  function dessiner() { if (!S || retard) return; retard = requestAnimationFrame(() => { retard = 0; peindre(); }); }
  function peindre() {
    if (!S) return;
    const el = S.el;
    el.seg.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.qui === S.qui)));
    el.tabs.querySelectorAll('button').forEach(b => b.setAttribute('aria-selected', String(b.dataset.tab === S.tab)));
    const urgent = liste().filter(a => etatDe(a) === 'ouverte' && etatAction(a)[2] <= 2).length, badge = el.tabs.querySelector('.co-badge');
    badge.textContent = urgent ? String(urgent) : ''; badge.classList.toggle('on', urgent > 0);
    badge.setAttribute('aria-label', urgent ? urgent + ' action(s) à traiter' : '');
    const pane = h('div', { class: 'pane co-pane', 'data-vue': S.tab });
    if (S.panne) pane.appendChild(h('div', { class: 'notice' }, h('b', { text: 'Les affaires ne sont pas accessibles. ' }),
      'Si c\'est la première utilisation, la table « affaires » doit être créée dans Supabase avec le script fourni (outils/commercial.sql). Sinon, vérifiez votre connexion.'));
    VUES[S.tab](pane);
    const haut = el.body.scrollTop;
    el.body.replaceChildren(pane);
    el.body.scrollTop = haut;
  }
  const tete = titre => h('div', { class: 'pane-head' }, h('h2', { text: titre }));
  /* une case : [chiffre, libellé, précision facultative, 'alerte' pour le rouge de la marque] */
  const stats = cases => h('div', { class: 'stats co-stats' }, cases.map(c => h('div', { class: c[3] || null }, h('b', { text: c[0] }), h('span', { text: c[1] }), c[2] ? h('small', { text: c[2] }) : null)));
  const pret = () => S.charge.o && S.charge.h;
  const vide = texte => h('div', { class: 'card empty', text: pret() ? texte : 'Chargement…' });
  function segment(nom, choix, valeur, surChoix) {
    return h('div', { class: 'seg', role: 'group', 'aria-label': nom }, choix.map(o => h('button', { type: 'button', 'aria-pressed': String(valeur === o[0]), onclick: () => surChoix(o[0]) }, o[1])));
  }
  function demarrage() {
    return h('div', { class: 'steps' },
      h('div', { class: 'step' }, h('b', { text: 'Créer une affaire' }), h('p', { text: 'Une demande de prix, un prospect à rappeler : chaque affaire a son client, son montant et sa prochaine action.' }),
        h('button', { class: 'btn primary', type: 'button', onclick: () => ficheAffaire(null) }, SP.icon('plus'), 'Nouvelle affaire')),
      h('div', { class: 'step' }, h('b', { text: 'Reprendre l\'existant' }), h('p', { text: 'Importez votre liste de prospects ou un export de vos devis, depuis Excel ou un fichier CSV.' }),
        h('button', { class: 'btn', type: 'button', onclick: outils }, SP.icon('upload'), 'Importer')),
      h('div', { class: 'step' }, h('b', { text: 'Voir un exemple' }), h('p', { text: 'Des affaires fictives pour découvrir le pipeline, les relances et les chiffres. Elles se suppriment en un geste.' }),
        h('button', { class: 'btn', type: 'button', onclick: chargerExemples }, 'Charger des exemples')));
  }

  /* ---------- pipeline : une colonne par étape, les cartes se glissent de l'une à l'autre ---------- */
  function vuePipeline(pane) {
    const tout = liste(), ouv = visibles(tout.filter(a => etatDe(a) === 'ouverte'));
    pane.appendChild(tete('Pipeline'));
    if (!tout.length && pret() && !S.panne) { pane.appendChild(demarrage()); return; }
    const pond = ouv.reduce((s, a) => s + montant(a) * PROBA[a.etape] / 100, 0), urgent = ouv.filter(a => etatAction(a)[2] <= 2).length, enRetard = ouv.filter(a => etatAction(a)[2] === 1).length;
    pane.appendChild(stats([[String(ouv.length), ouv.length > 1 ? 'Affaires en cours' : 'Affaire en cours', 'sur ' + ETAPES.length + ' étapes'], [kEuro(somme(ouv)), 'Montant en jeu', 'hors taxes'], [kEuro(pond), 'Pondéré par étape', 'selon les chances de chaque étape'], [String(urgent), 'À traiter aujourd\'hui', enRetard ? 'dont ' + enRetard + ' en retard' : '', urgent ? 'alerte' : '']]));
    const mois = SP.today().slice(0, 7), duMois = e => visibles(tout.filter(a => a.etape === e && String(a.clos || '').slice(0, 7) === mois));
    const fin = h('div', { class: 'co-fin' }, issue('gagnee', duMois('gagnee')), issue('perdue', duMois('perdue')));
    if (S.large) {
      const grid = h('div', { class: 'co-kan', style: '--n:' + ETAPES.length });
      ETAPES.forEach(e => grid.appendChild(colonne(e, trier(ouv.filter(a => a.etape === e.id)))));
      grid.appendChild(fin);
      pane.appendChild(grid);
      pane.appendChild(h('div', { class: 'small muted', text: 'Glissez une carte d\'une colonne à l\'autre pour la faire avancer, ou sur « Gagnées » et « Perdues » pour la conclure. La pastille d\'une carte sert à noter ce qui a été fait et à planifier la suite.' }));
      return;
    }
    pane.appendChild(h('div', { class: 'pl-strip co-strip', role: 'group', 'aria-label': 'Étape affichée' }, ETAPES.map(e => {
      const l = ouv.filter(a => a.etape === e.id);
      return h('button', { type: 'button', 'aria-pressed': String(e.id === S.etape), onclick: () => { S.etape = e.id; prefs.set('co.etape', e.id); dessiner(); } },
        h('span', { text: e.bref }), h('b', { class: 'num', text: String(l.length) }), h('i', { class: l.some(a => etatAction(a)[2] <= 2) ? 'plein' : null, 'aria-hidden': 'true' }));
    })));
    const e = ETAPES.find(x => x.id === S.etape), l = trier(ouv.filter(a => a.etape === e.id));
    pane.appendChild(h('div', { class: 'co-tel' }, h('div', { class: 'small muted', text: e.aide + (l.length ? ' · ' + kEuro(somme(l)) : '') }),
      l.map(carte), l.length ? null : h('div', { class: 'pl-vide', text: 'Aucune affaire à cette étape' }),
      h('button', { class: 'pl-add', type: 'button', onclick: () => ficheAffaire(null, { etape: e.id }) }, SP.icon('plus'), 'Ajouter')));
    pane.appendChild(fin);
  }
  function colonne(e, l) {
    const cell = zone(e.id, 'pl-cell co-cell'), n = S.plus === e.id ? 400 : 25;
    l.slice(0, n).forEach(a => cell.appendChild(carte(a)));
    if (l.length > n) cell.appendChild(h('button', { class: 'pl-add', type: 'button', onclick: () => { S.plus = e.id; dessiner(); } }, 'Afficher les ' + (l.length - n) + ' autres'));
    cell.appendChild(h('button', { class: 'pl-add', type: 'button', 'aria-label': 'Ajouter une affaire à l\'étape ' + e.nom, onclick: () => ficheAffaire(null, { etape: e.id }) }, SP.icon('plus'), 'Ajouter'));
    return h('div', { class: 'co-col' },
      h('div', { class: 'pl-dh co-dh', title: e.aide + ' · chance de gagner : ' + e.p + ' %' }, h('span', null, e.nom, h('span', { class: 'num co-n', text: String(l.length) })), h('span', { class: 'num co-p', text: e.p + ' %' })),
      h('div', { class: 'co-tot' }, h('b', { text: l.length ? kEuro(somme(l)) : '–' }), l.length ? h('span', { text: 'pondéré ' + kEuro(somme(l) * e.p / 100) }) : null),
      h('div', { class: 'co-jauge', 'aria-hidden': 'true' }, h('i', { style: 'width:' + e.p + '%' })), cell);
  }
  /* une zone où déposer une carte : une colonne du pipeline, ou les cases « Gagnées » et « Perdues » */
  function zone(etape, cls) {
    const cell = h('div', { class: cls });
    cell.addEventListener('dragover', ev => { if (glisse && glisse.etape !== etape) { ev.preventDefault(); cell.classList.add('over'); } });
    cell.addEventListener('dragleave', ev => { if (!cell.contains(ev.relatedTarget)) cell.classList.remove('over'); });
    cell.addEventListener('drop', ev => {
      cell.classList.remove('over');
      if (!glisse) return;
      ev.preventDefault();
      const g = glisse; glisse = null;
      changerEtape(g.id, etape);
    });
    return cell;
  }
  function glissable(card, info) {
    card.setAttribute('draggable', 'true');
    card.addEventListener('dragstart', ev => { glisse = info; try { ev.dataTransfer.setData('text/plain', info.id); ev.dataTransfer.effectAllowed = 'move'; } catch (x) { /* navigateur ancien */ } card.classList.add('prise'); document.body.classList.add('co-glisse'); });
    card.addEventListener('dragend', () => { glisse = null; card.classList.remove('prise'); document.body.classList.remove('co-glisse'); document.querySelectorAll('.co .over').forEach(c => c.classList.remove('over')); });
  }
  function carte(a) {
    const ea = etatAction(a), dort = sommeil(a);
    const card = h('div', { class: 'pl-card co-card', 'data-etape': a.etape },
      h('button', { class: 'pl-lien', type: 'button', onclick: () => ficheAffaire(a.id) },
        h('span', { class: 't', text: a.client || 'Client à préciser' }),
        h('span', { class: 's', text: a.titre || 'Affaire sans objet' }),
        h('span', { class: 'co-mt' + (montant(a) ? '' : ' vide'), text: montant(a) ? euro(a.montant) : 'À chiffrer' })),
      h('span', { class: 'pl-pills' },
        h('button', { class: 'pill pl-etat ' + ea[0], type: 'button', title: 'Noter ce qui a été fait et planifier la suite', onclick: () => fait(a.id) }, ea[1]),
        a.devis && a.devis.numero ? h('span', { class: 'pill neutral', text: 'Devis ' + a.devis.numero }) : null,
        dort >= DORT && ea[2] <= 1 ? h('span', { class: 'pill warn', title: 'Rien de noté depuis ' + dort + ' jours, et rien de prévu', text: 'Dort depuis ' + dort + ' j' }) : null));
    glissable(card, { id: a.id, etape: a.etape });
    return card;
  }
  function issue(etape, l) {
    const z = zone(etape, 'co-issue ' + etape);
    z.appendChild(h('div', { class: 'co-issue-t' }, SP.icon(etape === 'gagnee' ? 'flag' : 'close'), h('b', { text: NOM[etape] + 's ce mois' })));
    z.appendChild(h('div', { class: 'co-issue-n', text: l.length ? l.length + ' · ' + kEuro(somme(l)) : 'Aucune' }));
    l.slice(0, 3).forEach(a => z.appendChild(h('button', { class: 'pl-lien co-mini', type: 'button', onclick: () => ficheAffaire(a.id) },
      h('span', { class: 't', text: a.client || 'Client à préciser' }), h('span', { class: 's', text: [a.titre, montant(a) ? euro(a.montant) : ''].filter(Boolean).join(' · ') }))));
    if (l.length > 3) z.appendChild(h('button', { class: 'pl-add', type: 'button', onclick: () => { S.tab = 'devis'; S.quels = etape === 'gagnee' ? 'gagnes' : 'perdus'; prefs.set('co.tab', 'devis'); dessiner(); } }, 'Tout voir'));
    return z;
  }

  /* ---------- à faire : les prochaines actions, de la plus urgente à la plus lointaine ---------- */
  function vueAFaire(pane) {
    const auj = SP.today(), fin = SP.addDays(auj, 7);
    const ouv = visibles(liste().filter(a => etatDe(a) === 'ouverte'));
    const g = { retard: [], jour: [], semaine: [], tard: [], sans: [] };
    ouv.forEach(a => { const d = a.prochaine && a.prochaine.date; (!d ? g.sans : d < auj ? g.retard : d === auj ? g.jour : d <= fin ? g.semaine : g.tard).push(a); });
    const parDate = (x, y) => String(x.prochaine.date).localeCompare(String(y.prochaine.date)) || montant(y) - montant(x);
    pane.appendChild(tete('À faire'));
    pane.appendChild(stats([[String(g.retard.length), 'En retard'], [String(g.jour.length), 'Aujourd\'hui'], [String(g.semaine.length), 'Dans les 7 jours'], [String(g.sans.length), 'Sans action prévue']]));
    if (!ouv.length) { pane.appendChild(vide('Aucune affaire en cours : rien à relancer.')); return; }
    const bloc = (titre, cls, l) => l.length ? h('section', { class: 'co-bloc' }, h('h3', { class: 'co-h3 ' + cls }, h('span', { text: titre }), h('span', { class: 'num', text: String(l.length) })), h('div', { class: 'list' }, l.map(ligneAction))) : null;
    [bloc('En retard', 'crit', g.retard.sort(parDate)), bloc('Aujourd\'hui', 'warn', g.jour.sort(parDate)), bloc('Sans action prévue', 'crit', g.sans.sort((x, y) => montant(y) - montant(x))),
      bloc('Dans les 7 jours', '', g.semaine.sort(parDate)), bloc('Plus tard', '', g.tard.sort(parDate))].forEach(b => { if (b) pane.appendChild(b); });
  }
  function ligneAction(a) {
    const n = a.prochaine || {}, ea = etatAction(a), act = ACTIONS[n.type] || ACTIONS.tache;
    return h('div', { class: 'item co-ligne' },
      h('span', { class: 'co-ico ' + ea[0], 'aria-hidden': 'true' }, SP.icon(act[1])),
      h('button', { class: 'grow pl-lien', type: 'button', onclick: () => ficheAffaire(a.id) },
        h('span', { class: 't', text: (n.date ? act[0] + ' · ' : '') + (a.client || 'Client à préciser') }),
        h('span', { class: 's', text: [a.titre, NOM[a.etape], montant(a) ? euro(a.montant) : '', n.note].filter(Boolean).join(' · ') })),
      n.date ? h('span', { class: 'pill ' + ea[0], text: n.date === SP.today() ? 'Aujourd\'hui' : court(n.date) }) : null,
      h('button', { class: 'btn sm', type: 'button', onclick: () => fait(a.id) }, n.date ? 'C\'est fait' : 'Planifier'));
  }

  /* ---------- fenêtres courtes : action faite, affaire gagnée, perdue, envoi au Planning ---------- */
  /* une fenêtre de la brique : son contenu défile au lieu de se tasser quand il dépasse la hauteur de l'écran */
  const fenetre = opts => { const m = SP.modal(opts); m.sheet.classList.add('co-sheet'); return m; };
  const rappel = a => h('div', { class: 'co-rappel' }, h('b', { text: a.client || 'Client à préciser' }),
    h('span', { class: 'muted', text: [a.titre, montant(a) ? euro(a.montant) : '', NOM[a.etape]].filter(Boolean).join(' · ') }));
  const cle = lab => 'co-' + SP.norm(lab).replace(/ /g, '-');
  const saisie = (o, k, lab, attrs) => { const i = h('input', Object.assign({ class: 'input', id: cle(lab), value: o[k] == null ? '' : o[k], oninput: () => { o[k] = i.value; } }, attrs)); return h('label', { class: 'field' }, h('span', { text: lab }), i); };
  const choix = (o, k, lab, opts) => { const s = h('select', { class: 'input', id: cle(lab), onchange: () => { o[k] = s.value; } }, opts.map(x => h('option', { value: x[0], text: x[1], selected: o[k] === x[0] }))); return h('label', { class: 'field' }, h('span', { text: lab }), s); };
  /* le bloc « prochaine action » : quoi, quand (avec des raccourcis), et une précision */
  function blocSuite(s) {
    const date = h('input', { class: 'input', type: 'date', id: 'co-suite-date', value: s.date || '', oninput: () => { s.date = date.value; } });
    const type = h('select', { class: 'input', id: 'co-suite-type', onchange: () => { s.type = type.value; } }, Object.keys(ACTIONS).map(k => h('option', { value: k, text: ACTIONS[k][0], selected: s.type === k })));
    const note = h('input', { class: 'input', id: 'co-suite-note', value: s.note || '', placeholder: 'Facultatif : la personne à joindre, le point à aborder…', oninput: () => { s.note = note.value; } });
    return h('div', { class: 'co-box' }, h('b', { text: 'Prochaine action' }),
      h('div', { class: 'fgrid' }, h('label', { class: 'field' }, h('span', { text: 'Quoi' }), type), h('label', { class: 'field' }, h('span', { text: 'Quand' }), date)),
      h('div', { class: 'co-vite' }, [['Demain', 1], ['Dans 3 jours', 3], ['Dans 1 semaine', 7], ['Dans 2 semaines', 14], ['Dans 1 mois', 30]].map(o =>
        h('button', { class: 'btn sm ghost', type: 'button', onclick: () => { s.date = dans(o[1]); date.value = s.date; } }, o[0]))),
      h('label', { class: 'field' }, h('span', { text: 'Précision' }), note));
  }
  /* l'action est faite : on note ce qui s'est dit, puis on planifie la suivante (une affaire en cours en a toujours une) */
  function fait(id) {
    const a = toutes().get(id);
    if (!a) return;
    const n = a.prochaine || {}, act = ACTIONS[n.type] || ACTIONS.tache;
    const suite = { type: a.etape === 'devis' || a.etape === 'negociation' ? 'relance' : 'appel', date: dans(a.etape === 'devis' ? RELANCE : 3), note: '' };
    const m = fenetre({ titre: n.date ? 'Action faite' : 'Planifier une action' });
    const cr = h('textarea', { class: 'input', id: 'co-cr', placeholder: 'Ce qui s\'est dit, ce qui a été convenu…' });
    m.body.append(rappel(a), n.date ? h('label', { class: 'field' }, h('span', { text: act[0] + ', prévu le ' + court(n.date) + (n.note ? ' (' + n.note + ')' : '') + ' : compte rendu' }), cr) : null, blocSuite(suite));
    const ok = h('button', { class: 'btn primary', type: 'button', onclick: async () => {
      if (!suite.date) { SP.toast('Indiquez la date de la prochaine action.', true); return; }
      ok.disabled = true;
      const d = Object.assign({}, a);
      if (n.date) noter(d, n.type || 'tache', cr.value.trim() || act[0] + ' : fait.');
      d.prochaine = { type: suite.type, date: suite.date, note: String(suite.note || '').trim() };
      if (await enregistrer(id, d)) { m.close(); SP.toast('Prochaine action le ' + court(suite.date) + '.'); } else ok.disabled = false;
    } }, 'Enregistrer');
    m.setActions(h('button', { class: 'btn', type: 'button', onclick: () => m.close() }, 'Annuler'), ok);
  }
  function gagner(id) {
    const a = toutes().get(id);
    if (!a) return;
    const c = Object.assign({ numero: '', date: SP.today(), livraison: '' }, a.commande), f = { montant: a.montant || '' };
    if (!c.date) c.date = SP.today();
    const m = fenetre({ titre: 'Affaire gagnée' });
    const planning = h('input', { type: 'checkbox', id: 'co-plan', checked: true });
    m.body.append(rappel(a),
      h('div', { class: 'fgrid' }, saisie(c, 'numero', 'N° de commande du client'), saisie(c, 'date', 'Date de la commande', { type: 'date' })),
      h('div', { class: 'fgrid' }, saisie(f, 'montant', 'Montant commandé HT (€)', { inputmode: 'decimal' }), saisie(c, 'livraison', 'Livraison souhaitée', { type: 'date' })),
      h('label', { class: 'row co-coche' }, planning, h('span', { text: 'Préparer tout de suite la fabrication pour le Planning' })));
    const ok = h('button', { class: 'btn primary', type: 'button', onclick: async () => {
      if (!c.date) { SP.toast('Indiquez la date de la commande.', true); return; }
      ok.disabled = true;
      const num = String(c.numero || '').trim(), mt = nombre(f.montant);
      const d = noter(Object.assign({}, a, { etape: 'gagnee', clos: c.date, montant: mt, commande: { numero: num, date: c.date, livraison: c.livraison || '' }, prochaine: null, soldee: false }), 'gagnee', 'Commande' + (num ? ' ' + num : '') + ' de ' + euro(mt) + '.');
      delete d.motif;
      if (!await enregistrer(id, d)) { ok.disabled = false; return; }
      if (a.clientId) devenirClient(a.clientId);
      m.close(); SP.toast('Affaire gagnée : elle entre dans le carnet de commandes.');
      if (planning.checked) lancerFab(id);
    } }, 'Enregistrer la commande');
    m.setActions(h('button', { class: 'btn', type: 'button', onclick: () => m.close() }, 'Annuler'), ok);
  }
  function perdre(id) {
    const a = toutes().get(id);
    if (!a) return;
    const m = fenetre({ titre: 'Affaire perdue' });
    const motif = h('select', { class: 'input', id: 'co-motif' }, MOTIFS.map(x => h('option', { value: x, text: x, selected: a.motif === x })));
    const mot = h('textarea', { class: 'input', id: 'co-mot', placeholder: 'Ce qu\'il faut retenir pour la prochaine fois (facultatif)' });
    m.body.append(rappel(a), h('label', { class: 'field' }, h('span', { text: 'Pourquoi ?' }), motif), h('label', { class: 'field' }, h('span', { text: 'Commentaire' }), mot));
    const ok = h('button', { class: 'btn brand', type: 'button', onclick: async () => {
      ok.disabled = true;
      const d = noter(Object.assign({}, a, { etape: 'perdue', clos: SP.today(), motif: motif.value, prochaine: null, soldee: false }), 'perdue', motif.value + (mot.value.trim() ? ' : ' + mot.value.trim() : '') + '.');
      if (await enregistrer(id, d)) { m.close(); SP.toast('Affaire classée perdue (' + motif.value.toLowerCase() + ').'); } else ok.disabled = false;
    } }, 'Classer perdue');
    m.setActions(h('button', { class: 'btn', type: 'button', onclick: () => m.close() }, 'Annuler'), ok);
  }
  /* une commande part à l'atelier : une fabrication par ligne du devis (ou une seule), créée dans le Planning et reliée à l'affaire */
  function lancerFab(id) {
    const a = toutes().get(id);
    if (!a) return;
    const c = a.commande || {}, profil = SP.auth.profil || {};
    const lignes = ((a.devis && a.devis.lignes) || []).filter(l => l.des);
    const f = { site: SITES[a.site] ? a.site : (SITES[profil.site] ? profil.site : 'genas'), date: dans(1), besoin: c.livraison || '', commande: c.numero || '' };
    const pieces = lignes.length ? lignes.map(l => ({ on: true, designation: l.des, quantite: l.qte || '' })) : [{ on: true, designation: a.titre || '', quantite: '' }];
    const m = fenetre({ titre: 'Envoyer au Planning' });
    const zonePieces = h('div', { class: 'stack' }, pieces.map(p => h('div', { class: 'co-piece' },
      pieces.length > 1 ? h('input', { type: 'checkbox', checked: p.on, 'aria-label': 'Fabriquer cette ligne', onchange: ev => { p.on = ev.target.checked; } }) : null,
      h('input', { class: 'input grow', value: p.designation, 'aria-label': 'Ce qu\'il faut fabriquer', placeholder: 'Ce qu\'il faut fabriquer', oninput: ev => { p.designation = ev.target.value; } }),
      h('input', { class: 'input co-qte', value: p.quantite, inputmode: 'numeric', 'aria-label': 'Quantité', placeholder: 'Qté', oninput: ev => { p.quantite = ev.target.value; } }))));
    m.body.append(rappel(a),
      h('div', { class: 'field' }, h('span', { text: pieces.length > 1 ? 'Une fabrication par ligne du devis' : 'Ce qu\'il faut fabriquer, et combien' }), zonePieces),
      h('div', { class: 'fgrid' }, saisie(f, 'date', 'Jour prévu à l\'atelier', { type: 'date' }), saisie(f, 'besoin', 'Livraison souhaitée (facultatif)', { type: 'date' })),
      h('div', { class: 'fgrid' }, choix(f, 'site', 'Site de fabrication', Object.keys(SITES).map(k => [k, SITES[k]])), saisie(f, 'commande', 'N° de commande')),
      h('div', { class: 'small muted', text: 'La fabrication apparaît dans le Planning à l\'état « À lancer ». Avec une date de livraison souhaitée, elle entre aussi dans le planning de livraison (BL à éditer).' }));
    const ok = h('button', { class: 'btn primary', type: 'button', onclick: async () => {
      const choisies = pieces.filter(p => p.on && String(p.designation || '').trim());
      if (!choisies.length) { SP.toast('Indiquez ce qu\'il faut fabriquer.', true); return; }
      if (!f.date) { SP.toast('Indiquez le jour prévu à l\'atelier.', true); return; }
      ok.disabled = true;
      const maintenant = new Date().toISOString(), ids = [];
      for (const p of choisies) {
        const fid = store.newId(), fab = { client: a.client || '', commande: String(f.commande || '').trim(), designation: String(p.designation).trim(), quantite: String(p.quantite == null ? '' : p.quantite).trim(), site: f.site, date: f.date, besoin: f.besoin || '', statut: 'a-lancer',
          note: 'Commande venue de Commercial' + (a.devis && a.devis.numero ? ' · devis ' + a.devis.numero : ''), affaire: id, creeLe: maintenant, creePar: moi(), maj: maintenant };
        if (await store.set('fabrications', fid, fab)) { ids.push(fid); if (S) S.fabs['a-lancer'] = new Map(S.fabs['a-lancer']).set(fid, fab); }
      }
      if (!ids.length) { ok.disabled = false; return; }
      const cur = (S && toutes().get(id)) || a;
      const d = noter(Object.assign({}, cur, { fabs: (cur.fabs || []).concat(ids) }), 'fab', (ids.length > 1 ? ids.length + ' fabrications' : 'Fabrication') + ' au Planning du ' + court(f.date) + (f.besoin ? ', livraison souhaitée le ' + court(f.besoin) : '') + '.');
      if (f.besoin && !(cur.commande && cur.commande.livraison)) d.commande = Object.assign({}, cur.commande, { livraison: f.besoin });
      await enregistrer(id, d);
      m.close(); SP.toast(ids.length > 1 ? ids.length + ' fabrications ajoutées au Planning.' : 'Fabrication ajoutée au Planning du ' + court(f.date) + '.');
    } }, SP.icon('factory'), 'Envoyer au Planning');
    m.setActions(h('button', { class: 'btn', type: 'button', onclick: () => m.close() }, 'Plus tard'), ok);
  }

  /* ---------- fiche d'une affaire : étape, client, devis, prochaine action, fil des échanges ---------- */
  function ficheAffaire(id, defaut) {
    const src = id ? toutes().get(id) : null;
    if (id && !src) return;
    const profil = SP.auth.profil || {};
    const a = Object.assign({ client: '', contact: '', titre: '', montant: '', etape: 'piste', origine: '', site: SITES[profil.site] ? profil.site : 'genas', resp: profil.id || '' }, defaut, src ? JSON.parse(JSON.stringify(src)) : null);
    a.devis = Object.assign({ numero: '', date: '', validite: '', remise: '' }, a.devis);
    a.commande = Object.assign({ numero: '', date: '', livraison: '' }, a.commande);
    const lignes = (a.devis.lignes || []).map(l => Object.assign({}, l));
    const suite = Object.assign({ type: 'appel', date: id ? '' : dans(2), note: '' }, a.prochaine);
    const enCours = () => a.etape !== 'gagnee' && a.etape !== 'perdue', ouverteAuDepart = enCours();
    let courant = id, etapeSauvee = src ? src.etape : null;
    const m = fenetre({ titre: id ? 'Affaire' : 'Nouvelle affaire', large: true });
    const msg = h('div', { class: 'notice', style: 'display:none' });
    const dire = t => { msg.textContent = t; msg.style.display = ''; m.body.scrollTop = 0; };
    const noms = [...new Set([...S.clients.values()].map(c => c.nom).filter(Boolean))].sort((x, y) => x.localeCompare(y, 'fr'));

    // les étapes, en ligne : on clique pour faire avancer ou reculer l'affaire
    const pas = h('div', { class: 'co-pas', role: 'group', 'aria-label': 'Étape de l\'affaire' });
    function dessinerPas() {
      const rang = ETAPES.findIndex(x => x.id === a.etape);
      pas.replaceChildren(...ETAPES.map((e, i) => h('button', { type: 'button', class: i <= rang ? 'fait' : null, 'aria-pressed': String(a.etape === e.id), title: e.aide, onclick: () => { a.etape = e.id; dessinerPas(); } },
        h('i', { text: String(i + 1) }), h('span', { text: e.nom }))));
    }
    const rouvrir = async () => { m.close(); await changerEtape(courant, 'negociation'); ficheAffaire(courant); };
    const bandeau = () => h('div', { class: 'co-clos ' + a.etape }, SP.icon(a.etape === 'gagnee' ? 'flag' : 'close'),
      h('div', { class: 'grow' }, h('b', { text: (a.etape === 'gagnee' ? 'Affaire gagnée' : 'Affaire perdue') + (a.clos ? ' le ' + court(a.clos) : '') }),
        h('div', { class: 'small', text: a.etape === 'gagnee' ? euro(a.montant) : (a.motif || 'Motif non précisé') })),
      h('button', { class: 'btn sm ghost', type: 'button', onclick: rouvrir }, 'Rouvrir'));

    // le devis : numéro, dates, et des lignes facultatives qui font le montant
    const totalLigne = l => nombre(l.qte) * nombre(l.pu) * (1 - nombre(l.rem) / 100);
    const totalDevis = () => lignes.reduce((s, l) => s + totalLigne(l), 0) * (1 - nombre(a.devis.remise) / 100);
    const champMontant = saisie(a, 'montant', 'Montant estimé HT (€)', { inputmode: 'decimal' }), inMontant = champMontant.querySelector('input');
    const zoneLignes = h('div', { class: 'co-lignes' }), total = h('b', { class: 'co-total' });
    function majTotal() {
      inMontant.readOnly = lignes.length > 0;
      if (!lignes.length) { total.textContent = ''; return; }
      a.montant = Math.round(totalDevis() * 100) / 100; inMontant.value = SP.fmt(a.montant, 2); total.textContent = 'Total HT : ' + euro(a.montant);
    }
    function dessinerLignes() {
      const titres = lignes.length ? [h('div', { class: 'co-lg co-lg-h', 'aria-hidden': 'true' }, ['Désignation', 'Qté', 'Prix unitaire HT', 'Remise %', 'Total HT', ''].map(t => h('span', { text: t })))] : [];
      zoneLignes.replaceChildren(...titres, ...lignes.map((l, i) => {
        const tot = h('span', { class: 'co-lg-t', text: euro(totalLigne(l)) });
        const cel = (k, attrs) => { const inp = h('input', Object.assign({ class: 'input', value: l[k] == null ? '' : l[k], oninput: () => { l[k] = inp.value; tot.textContent = euro(totalLigne(l)); majTotal(); } }, attrs)); return inp; };
        return h('div', { class: 'co-lg' },
          cel('des', { class: 'input co-lg-d', placeholder: 'Désignation, dimensions, traitement…', 'aria-label': 'Désignation de la ligne ' + (i + 1) }),
          cel('qte', { placeholder: 'Qté', inputmode: 'decimal', 'aria-label': 'Quantité' }), cel('pu', { placeholder: 'Prix unitaire HT', inputmode: 'decimal', 'aria-label': 'Prix unitaire hors taxes' }),
          cel('rem', { placeholder: 'Remise %', inputmode: 'decimal', 'aria-label': 'Remise en pourcentage' }), tot,
          h('button', { class: 'iconbtn', type: 'button', 'aria-label': 'Retirer la ligne ' + (i + 1), onclick: () => { lignes.splice(i, 1); dessinerLignes(); majTotal(); } }, SP.icon('trash')));
      }));
    }
    const champRemise = saisie(a.devis, 'remise', 'Remise globale (%)', { inputmode: 'decimal' });
    champRemise.querySelector('input').addEventListener('input', majTotal);
    const boxDevis = h('div', { class: 'co-box' }, h('div', { class: 'row' }, h('b', { class: 'grow', text: 'Devis' }), total),
      h('div', { class: 'fgrid' }, saisie(a.devis, 'numero', 'N° de devis'), saisie(a.devis, 'date', 'Envoyé le', { type: 'date' }), saisie(a.devis, 'validite', 'Valable jusqu\'au', { type: 'date' }), champRemise),
      zoneLignes,
      h('div', { class: 'row' }, h('button', { class: 'btn sm', type: 'button', onclick: () => { lignes.push({ des: '', qte: 1, pu: '', rem: '' }); dessinerLignes(); majTotal(); const d = zoneLignes.lastChild.querySelector('input'); if (d) d.focus(); } }, SP.icon('plus'), 'Ajouter une ligne'),
        h('span', { class: 'small muted grow', text: 'Lignes facultatives : elles calculent le montant et donneront une fabrication par ligne au Planning.' })));

    // la commande, une fois l'affaire gagnée
    function blocCommande() {
      const ec = etatCommande(a), n = (a.fabs || []).length;
      return h('div', { class: 'co-box' }, h('div', { class: 'row' }, h('b', { class: 'grow', text: 'Commande' }), h('span', { class: 'pill ' + ec[0], text: ec[1] })),
        h('div', { class: 'fgrid' }, saisie(a.commande, 'numero', 'N° de commande du client'), saisie(a.commande, 'date', 'Date de la commande', { type: 'date' }), saisie(a.commande, 'livraison', 'Livraison souhaitée', { type: 'date' })),
        a.soldee ? h('div', { class: 'small muted', text: 'Commande soldée' + (a.soldeeLe ? ' le ' + court(a.soldeeLe) : '') + ' : elle est sortie du carnet.' })
          : h('div', { class: 'row' },
            h('button', { class: 'btn sm', type: 'button', onclick: async () => { if (await sauver(false)) { m.close(); lancerFab(courant); } } }, SP.icon('factory'), n ? 'Ajouter une fabrication' : 'Envoyer au Planning'),
            h('button', { class: 'btn sm ghost', type: 'button', onclick: async () => { a.soldee = true; a.soldeeLe = SP.today(); noter(a, 'livree', 'Commande marquée livrée.'); if (await sauver(true)) SP.toast('Commande soldée : elle sort du carnet.'); else { a.soldee = false; delete a.soldeeLe; } } }, SP.icon('check'), 'Marquer livrée'),
            n ? h('span', { class: 'small muted', text: n + ' fabrication' + (n > 1 ? 's' : '') + ' au Planning' }) : null));
    }

    // le fil de l'affaire
    const journal = h('div', { class: 'co-journal' });
    function dessinerJournal() {
      const j = (a.journal || []).slice().reverse();
      journal.replaceChildren(...(j.length ? j.slice(0, 60).map(e => h('div', { class: 'co-evt', 'data-t': e.t },
        h('span', { class: 'co-evt-q', text: quand(e.q) }),
        h('div', { class: 'grow' }, h('b', { text: FAIT[e.t] || 'Note' }), e.x ? h('span', { text: ' ' + e.x }) : null, e.p ? h('span', { class: 'muted small', text: ' · ' + e.p }) : null)))
        : [h('div', { class: 'small muted', text: 'Rien de noté pour l\'instant.' })]));
    }
    const note = h('input', { class: 'input grow', id: 'co-note', placeholder: 'Noter un appel, une information, une décision…', 'aria-label': 'Nouvelle note', onkeydown: ev => { if (ev.key === 'Enter') { ev.preventDefault(); ajouterNote(); } } });
    async function ajouterNote() {
      const t = note.value.trim();
      if (!t) return;
      noter(a, 'note', t); note.value = ''; dessinerJournal();
      if (courant) await sauver(false);
    }
    const boxJournal = h('div', { class: 'co-box' }, h('b', { text: 'Fil de l\'affaire' }), h('div', { class: 'row co-noter' }, note, h('button', { class: 'btn sm', type: 'button', onclick: ajouterNote }, 'Noter')), journal);

    const resps = SP.auth.actifs().filter(p => p.role === 'bureau').map(p => [p.id, p.nom || p.email || 'Sans nom']);
    if (a.resp && !resps.some(r => r[0] === a.resp)) resps.push([a.resp, SP.auth.nom(a.resp) || 'Ancien compte']);
    if (!a.resp) resps.unshift(['', 'Non attribuée']);
    m.body.append(msg, ouverteAuDepart ? pas : bandeau(),
      h('div', { class: 'fgrid' }, saisie(a, 'client', 'Client ou prospect', { list: 'co-clients', autocomplete: 'off', placeholder: 'Nom de la société' }), saisie(a, 'contact', 'Interlocuteur', { placeholder: 'Nom, téléphone ou e-mail' })),
      h('datalist', { id: 'co-clients' }, noms.map(n => h('option', { value: n }))),
      saisie(a, 'titre', 'Objet de l\'affaire', { placeholder: 'Exemple : 12 caisses export 1200 × 800 × 600, traitement NIMP 15' }),
      h('div', { class: 'fgrid' }, champMontant, choix(a, 'origine', 'Origine', [['', 'Non précisée']].concat(ORIGINES.map(o => [o, o]))),
        choix(a, 'site', 'Site', Object.keys(SITES).map(k => [k, SITES[k]])), choix(a, 'resp', 'Suivie par', resps)),
      boxDevis, a.etape === 'gagnee' ? blocCommande() : null, ouverteAuDepart ? blocSuite(suite) : null, boxJournal);
    dessinerPas(); dessinerLignes(); majTotal(); dessinerJournal();

    async function sauver(fermer) {
      ['client', 'contact', 'titre'].forEach(k => { a[k] = String(a[k] == null ? '' : a[k]).trim(); });
      if (!a.client) { dire('Indiquez le client ou le prospect.'); return false; }
      if (!a.titre) { dire('Indiquez l\'objet de l\'affaire : ce que le client demande.'); return false; }
      if (enCours() && !suite.date) { dire('Une affaire en cours garde toujours une prochaine action : indiquez sa date.'); return false; }
      ok.disabled = true;
      const c = await clientPour(a.client);
      if (!c) { ok.disabled = false; return false; }
      const d = JSON.parse(JSON.stringify(a)); delete d.id;
      d.clientId = c.id; d.client = c.nom; d.montant = nombre(a.montant);
      d.devis = { numero: String(a.devis.numero || '').trim(), date: a.devis.date || '', validite: a.devis.validite || '', remise: nombre(a.devis.remise),
        lignes: lignes.filter(l => String(l.des || '').trim() || nombre(l.pu)).map(l => ({ des: String(l.des || '').trim(), qte: nombre(l.qte), pu: nombre(l.pu), rem: nombre(l.rem) })) };
      if (lignes.length) d.montant = Math.round(totalDevis() * 100) / 100;
      if (d.etape === 'devis' && !d.devis.date) d.devis.date = SP.today();
      if (d.devis.date && !d.devis.validite) d.devis.validite = SP.addDays(d.devis.date, VALIDITE);
      if (enCours()) { d.prochaine = { type: suite.type, date: suite.date, note: String(suite.note || '').trim() }; delete d.commande; delete d.clos; delete d.motif; d.soldee = false; }
      else {
        d.prochaine = null;
        if (d.etape === 'gagnee') { d.commande = { numero: String(a.commande.numero || '').trim(), date: a.commande.date || d.clos || SP.today(), livraison: a.commande.livraison || '' }; d.clos = d.commande.date; }
        else delete d.commande;
      }
      if (!courant) { d.creeLe = new Date().toISOString(); d.creePar = moi(); noter(d, 'creation', 'Affaire créée à l\'étape « ' + NOM[d.etape] + ' ».'); }
      else if (etapeSauvee !== d.etape) noter(d, 'etape', NOM[etapeSauvee] + ' → ' + NOM[d.etape]);
      const idSauve = courant || store.newId(), reussi = await enregistrer(idSauve, d);
      ok.disabled = false;
      if (!reussi) return false;
      courant = idSauve; etapeSauvee = d.etape; a.journal = d.journal; a.creeLe = d.creeLe; a.creePar = d.creePar; a.clientId = d.clientId;
      if (fermer) { m.close(); SP.toast('Affaire enregistrée.'); } else dessinerJournal();
      return true;
    }
    const ok = h('button', { class: 'btn primary', type: 'button', onclick: () => sauver(true) }, 'Enregistrer');
    const conclure = suite2 => async () => { if (await sauver(false)) { m.close(); suite2(courant); } };
    m.setActions(
      id ? h('button', { class: 'btn danger', type: 'button', style: 'margin-right:auto', onclick: async () => {
        if (!await SP.confirm('Supprimer cette affaire et son fil ? Les fabrications déjà envoyées au Planning ne sont pas touchées.', 'Supprimer', true)) return;
        if (await store.remove('affaires', courant)) { if (S) { ranger(courant, null); dessiner(); } m.close(); SP.toast('Affaire supprimée.'); }
      } }, SP.icon('trash'), 'Supprimer') : null,
      id && ouverteAuDepart ? h('button', { class: 'btn', type: 'button', onclick: conclure(perdre) }, 'Perdue') : null,
      id && ouverteAuDepart ? h('button', { class: 'btn brand', type: 'button', onclick: conclure(gagner) }, SP.icon('flag'), 'Gagnée') : null,
      h('button', { class: 'btn', type: 'button', onclick: () => m.close() }, 'Annuler'), ok);
  }

  /* ---------- devis : ce qui attend une réponse, ce qui expire, ce qui a été gagné ou perdu ---------- */
  function etatDevis(a) { // [classe, libellé]
    if (a.etape === 'gagnee') return ['ok', 'Accepté'];
    if (a.etape === 'perdue') return ['neutral', 'Refusé'];
    if (a.etape === 'piste' || a.etape === 'chiffrage') return ['neutral', 'En préparation'];
    const v = a.devis && a.devis.validite, auj = SP.today();
    if (v && v < auj) return ['crit', 'Expiré depuis ' + ecart(v, auj) + ' j'];
    if (v && ecart(auj, v) <= 7) return ['warn', 'Expire dans ' + ecart(auj, v) + ' j'];
    return ['neutral', 'En attente'];
  }
  function vueDevis(pane) {
    const tout = liste().filter(a => a.devis && (a.devis.numero || a.devis.date));
    const cours = tout.filter(a => etatDe(a) === 'ouverte'), gagnes = tout.filter(a => a.etape === 'gagnee'), perdus = tout.filter(a => a.etape === 'perdue');
    const expires = cours.filter(a => a.devis.validite && a.devis.validite < SP.today()), clos = gagnes.length + perdus.length;
    const delais = gagnes.filter(a => a.devis.date && a.clos && a.clos >= a.devis.date).map(a => ecart(a.devis.date, a.clos));
    pane.appendChild(tete('Devis'));
    pane.appendChild(stats([[cours.length + ' · ' + kEuro(somme(cours)), 'En attente de réponse'], [expires.length + ' · ' + kEuro(somme(expires)), 'Dont expirés'],
      [clos ? pct(gagnes.length, clos) + ' %' : '–', 'Taux d\'acceptation'], [delais.length ? Math.round(delais.reduce((s, x) => s + x, 0) / delais.length) + ' j' : '–', 'Délai moyen de réponse']]));
    pane.appendChild(h('div', { class: 'row' }, segment('Devis affichés', [['cours', 'En attente'], ['gagnes', 'Acceptés'], ['perdus', 'Refusés'], ['tous', 'Tous']], S.quels, v => { S.quels = v; dessiner(); }),
      h('span', { class: 'grow' }), h('span', { class: 'small muted', text: 'Taux et délai calculés sur les douze derniers mois.' })));
    const l = visibles({ cours, gagnes, perdus, tous: tout }[S.quels] || cours).sort((x, y) => String(y.devis.date || '').localeCompare(String(x.devis.date || '')));
    if (!l.length) { pane.appendChild(vide(tout.length ? 'Aucun devis dans cette liste.' : 'Aucun devis pour l\'instant : indiquez un numéro de devis dans une affaire, ou importez un export de vos devis.')); return; }
    pane.appendChild(h('div', { class: 'list' }, l.slice(0, 200).map(a => {
      const e = etatDevis(a);
      return h('button', { class: 'item co-ligne', type: 'button', onclick: () => ficheAffaire(a.id) },
        h('div', { class: 'grow' }, h('div', { class: 't', text: (a.devis.numero ? 'Devis ' + a.devis.numero : 'Devis sans numéro') + ' · ' + (a.client || 'Client à préciser') }),
          h('div', { class: 's', text: [a.titre, a.devis.date ? 'envoyé le ' + court(a.devis.date) : 'pas encore envoyé', etatDe(a) === 'ouverte' && a.devis.validite ? 'valable jusqu\'au ' + court(a.devis.validite) : '', a.etape === 'perdue' ? a.motif : ''].filter(Boolean).join(' · ') })),
        montant(a) ? h('b', { class: 'co-mt', text: euro(a.montant) }) : null, h('span', { class: 'pill ' + e[0], text: e[1] }));
    })));
    if (l.length > 200) pane.appendChild(h('div', { class: 'small muted', text: 'Affichage des 200 devis les plus récents sur ' + l.length + ' : précisez la recherche.' }));
  }

  /* ---------- carnet de commandes : les affaires gagnées qui restent à fabriquer et à livrer, par client ---------- */
  function vueCarnet(pane) {
    const tout = liste(), cmd = visibles(tout.filter(a => etatDe(a) === 'commande')), livrees = tout.filter(a => etatDe(a) === 'soldee' && String(a.clos || '') >= S.debut);
    const etats = new Map(cmd.map(a => [a.id, etatCommande(a)])), auj = SP.today();
    pane.appendChild(tete('Carnet de commandes'));
    pane.appendChild(stats([[kEuro(somme(cmd)), 'Carnet à livrer'], [String(cmd.length), cmd.length > 1 ? 'Commandes en cours' : 'Commande en cours'],
      [String(cmd.filter(a => etats.get(a.id)[2] === 0).length), 'À envoyer au Planning'], [kEuro(somme(livrees)), 'Livré sur 12 mois']]));
    if (!cmd.length) { pane.appendChild(vide('Le carnet est vide : une affaire gagnée y entre automatiquement, jusqu\'à sa livraison.')); return; }
    const groupes = new Map();
    cmd.forEach(a => { const k = a.clientId || 'nom:' + SP.norm(a.client); if (!groupes.has(k)) groupes.set(k, { nom: a.client || 'Client à préciser', l: [] }); groupes.get(k).l.push(a); });
    const total = somme(cmd), parLivraison = (x, y) => String((x.commande || {}).livraison || '9999').localeCompare(String((y.commande || {}).livraison || '9999'));
    [...groupes.values()].sort((x, y) => somme(y.l) - somme(x.l)).forEach(g => pane.appendChild(h('section', { class: 'co-bloc' },
      h('h3', { class: 'co-h3' }, h('span', { text: g.nom }), h('span', { class: 'num', text: kEuro(somme(g.l)) + ' · ' + pct(somme(g.l), total) + ' % du carnet' })),
      h('div', { class: 'list' }, g.l.sort(parLivraison).map(a => {
        const e = etats.get(a.id), c = a.commande || {}, tard = c.livraison && c.livraison < auj;
        return h('div', { class: 'item co-ligne' },
          h('button', { class: 'grow pl-lien', type: 'button', onclick: () => ficheAffaire(a.id) },
            h('span', { class: 't', text: a.titre || 'Commande' }),
            h('span', { class: 's', text: [c.numero ? 'Cde ' + c.numero : '', c.date ? 'du ' + court(c.date) : '', c.livraison ? 'livraison souhaitée le ' + court(c.livraison) : 'date de livraison à préciser'].filter(Boolean).join(' · ') })),
          h('b', { class: 'co-mt', text: euro(a.montant) }),
          tard ? h('span', { class: 'pill crit', text: 'Livraison dépassée' }) : null, h('span', { class: 'pill ' + e[0], text: e[1] }),
          e[2] === 0 ? h('button', { class: 'btn sm primary', type: 'button', onclick: () => lancerFab(a.id) }, SP.icon('factory'), 'Planning') : null);
      })))));
  }

  /* ---------- clients et prospects : qui pèse quoi, où en est la relation ---------- */
  function vueClients(pane) {
    const ch = chiffresClients(), neuf = { ca: 0, pipe: 0, gagnees: 0, perdues: 0, dernier: '', prochaine: '', l: [] };
    const rows = [...S.clients].map(e => ({ id: e[0], c: e[1], f: ch.get(e[0]) || neuf })).sort((x, y) => (y.f.ca - x.f.ca) || (y.f.pipe - x.f.pipe) || String(x.c.nom).localeCompare(String(y.c.nom), 'fr'));
    const total = rows.reduce((s, r) => s + r.f.ca, 0), prospects = rows.filter(r => r.c.type === 'prospect').length, trois = rows.slice(0, 3).reduce((s, r) => s + r.f.ca, 0);
    pane.appendChild(tete('Clients et prospects'));
    pane.appendChild(stats([[String(rows.length - prospects), 'Clients'], [String(prospects), 'Prospects'], [kEuro(total), 'Gagné sur 12 mois'], [total ? pct(trois, total) + ' %' : '–', 'Poids des 3 premiers']]));
    pane.appendChild(h('div', { class: 'row' }, segment('Fiches affichées', [['tous', 'Tous'], ['clients', 'Clients'], ['prospects', 'Prospects']], S.genre, v => { S.genre = v; dessiner(); }),
      h('span', { class: 'grow' }), h('span', { class: 'small muted', text: 'Classés par chiffre gagné sur douze mois.' })));
    const f = SP.norm(S.filtre);
    const l = rows.filter(r => (S.genre === 'tous' || (S.genre === 'prospects') === (r.c.type === 'prospect')) && (!f || SP.norm([r.c.nom, r.c.code, r.c.secteur].concat((r.c.contacts || []).map(p => p.nom)).join(' ')).indexOf(f) >= 0));
    if (!l.length) { pane.appendChild(h('div', { class: 'card empty', text: rows.length ? 'Aucune fiche ne correspond.' : 'Aucun client pour l\'instant : ils se créent avec la première affaire, ou par import.' })); return; }
    const auj = SP.today();
    pane.appendChild(h('div', { class: 'list' }, l.slice(0, 150).map(r => {
      const c = r.c, x = r.f, part = total ? 100 * x.ca / total : 0;
      return h('button', { class: 'item co-client', type: 'button', onclick: () => ficheClient(r.id) },
        h('div', { class: 'grow' }, h('div', { class: 't', text: c.nom + (c.code ? ' (' + c.code + ')' : '') }),
          h('div', { class: 's', text: [x.ca ? 'gagné ' + kEuro(x.ca) : '', x.pipe ? 'en cours ' + kEuro(x.pipe) : '', x.dernier ? 'dernier échange le ' + court(x.dernier) : 'aucune affaire suivie'].filter(Boolean).join(' · ') }),
          x.ca ? h('div', { class: 'co-poids', title: 'Part du chiffre gagné sur douze mois' }, h('i', { style: 'width:' + Math.max(1, part).toFixed(1) + '%' })) : null),
        x.ca ? h('b', { class: 'co-mt', text: Math.round(part) + ' %' }) : null,
        c.type === 'prospect' ? h('span', { class: 'pill warn', text: 'Prospect' }) : null,
        x.prochaine ? h('span', { class: 'pill ' + (x.prochaine < auj ? 'crit' : x.prochaine === auj ? 'warn' : 'neutral'), text: x.prochaine === auj ? 'Aujourd\'hui' : court(x.prochaine) }) : null);
    })));
    if (l.length > 150) pane.appendChild(h('div', { class: 'small muted', text: 'Affichage des 150 premières fiches sur ' + l.length + ' : précisez la recherche.' }));
  }
  /* la fiche commerciale d'un client : contacts, note, chiffres et affaires (les adresses de livraison restent dans Livraison) */
  function ficheClient(id) {
    const src = S.clients.get(id);
    if (!src) return;
    const c = JSON.parse(JSON.stringify(src)), ch = chiffresClients();
    c.contacts = c.contacts || []; if (!c.type) c.type = 'client';
    const x = ch.get(id) || { ca: 0, pipe: 0, gagnees: 0, perdues: 0, l: [] }, total = [...ch.values()].reduce((s, y) => s + y.ca, 0);
    const m = fenetre({ titre: c.nom || 'Client', large: true });
    const zone = h('div', { class: 'stack' });
    function contacts() {
      zone.replaceChildren(...c.contacts.map((p, n) => {
        const cel = (k, ph, attrs) => { const i = h('input', Object.assign({ class: 'input', value: p[k] || '', placeholder: ph, 'aria-label': ph + ' du contact ' + (n + 1), oninput: () => { p[k] = i.value; } }, attrs)); return i; };
        return h('div', { class: 'co-contact' }, cel('nom', 'Nom'), cel('fonction', 'Fonction'), cel('tel', 'Téléphone', { type: 'tel' }), cel('email', 'E-mail', { type: 'email' }),
          h('button', { class: 'iconbtn', type: 'button', 'aria-label': 'Retirer le contact ' + (n + 1), onclick: () => { c.contacts.splice(n, 1); contacts(); } }, SP.icon('trash')));
      }), h('div', null, h('button', { class: 'btn sm', type: 'button', onclick: () => { c.contacts.push({ id: SP.uid(), nom: '', fonction: '', tel: '', email: '' }); contacts(); } }, SP.icon('plus'), 'Ajouter un contact')));
    }
    contacts();
    const note = h('textarea', { class: 'input', id: 'co-note-client', placeholder: 'Habitudes, exigences, historique de la relation…' }); note.value = c.noteCom || '';
    const affaires = x.l.slice().sort((p, q) => (etatDe(p) === 'ouverte' ? 0 : 1) - (etatDe(q) === 'ouverte' ? 0 : 1) || String(dateDe(q)).localeCompare(String(dateDe(p))));
    m.body.append(
      stats([[kEuro(x.ca), 'Gagné sur 12 mois'], [total && x.ca ? pct(x.ca, total) + ' %' : '–', 'Poids dans le chiffre'], [kEuro(x.pipe), 'En cours'], [x.gagnees + x.perdues ? pct(x.gagnees, x.gagnees + x.perdues) + ' %' : '–', 'Taux de transformation']]),
      h('div', { class: 'fgrid' }, saisie(c, 'nom', 'Nom de la société'), saisie(c, 'code', 'Code client'), choix(c, 'type', 'Statut', [['client', 'Client'], ['prospect', 'Prospect']]), saisie(c, 'secteur', 'Activité', { placeholder: 'Exemple : mécanique, export' })),
      h('div', { class: 'field' }, h('span', { text: 'Contacts' }), zone),
      h('label', { class: 'field' }, h('span', { text: 'Note commerciale' }), note),
      h('div', { class: 'field' }, h('span', { text: 'Affaires des douze derniers mois' }), affaires.length ? h('div', { class: 'list' }, affaires.slice(0, 30).map(a => {
        const ouverte = etatDe(a) === 'ouverte', e = ouverte ? etatAction(a) : a.etape === 'gagnee' ? ['ok', 'Gagnée'] : ['neutral', 'Perdue'];
        return h('button', { class: 'item co-ligne', type: 'button', onclick: () => ficheAffaire(a.id) },
          h('div', { class: 'grow' }, h('div', { class: 't', text: a.titre || 'Affaire' }), h('div', { class: 's', text: [ouverte ? NOM[a.etape] : 'conclue le ' + court(dateDe(a)), a.devis && a.devis.numero ? 'devis ' + a.devis.numero : ''].filter(Boolean).join(' · ') })),
          montant(a) ? h('b', { class: 'co-mt', text: euro(a.montant) }) : null, h('span', { class: 'pill ' + e[0], text: e[1] }));
      })) : h('div', { class: 'small muted', text: 'Aucune affaire suivie pour ce client.' })),
      h('div', { class: 'small muted', text: 'Les adresses de livraison de ce client se gèrent dans Livraison, onglet Clients.' }));
    const ok = h('button', { class: 'btn primary', type: 'button', onclick: async () => {
      c.nom = String(c.nom || '').trim();
      if (!c.nom) { SP.toast('Le nom de la société est obligatoire.', true); return; }
      ok.disabled = true;
      c.contacts = c.contacts.filter(p => [p.nom, p.tel, p.email].some(v => String(v || '').trim())); c.noteCom = note.value.trim(); c.maj = new Date().toISOString();
      if (!await store.set('clients', id, c)) { ok.disabled = false; return; }
      if (S) S.clients = new Map(S.clients).set(id, c);
      if (c.nom !== src.nom) for (const a of x.l) await enregistrer(a.id, Object.assign({}, a, { client: c.nom })); // le nouveau nom suit sur ses affaires
      m.close(); SP.toast('Fiche enregistrée.'); dessiner();
    } }, 'Enregistrer');
    m.setActions(h('button', { class: 'btn', type: 'button', style: 'margin-right:auto', onclick: () => { m.close(); ficheAffaire(null, { client: c.nom }); } }, SP.icon('plus'), 'Nouvelle affaire'),
      h('button', { class: 'btn', type: 'button', onclick: () => m.close() }, 'Annuler'), ok);
  }

  /* ---------- chiffres : le tableau de bord du dirigeant ---------- */
  function vueChiffres(pane) {
    const tout = liste(), mois = SP.today().slice(0, 7);
    const ouv = tout.filter(a => etatDe(a) === 'ouverte'), carnet = tout.filter(a => etatDe(a) === 'commande');
    const gagnees = tout.filter(a => a.etape === 'gagnee' && String(a.clos || '') >= S.debut), perdues = tout.filter(a => a.etape === 'perdue' && String(a.clos || '') >= S.debut);
    const clos = gagnees.length + perdues.length, vG = somme(gagnees), vP = somme(perdues);
    const pond = ouv.reduce((s, a) => s + montant(a) * PROBA[a.etape] / 100, 0);
    const delais = gagnees.filter(a => a.creeLe && a.clos).map(a => Math.max(0, ecart(String(a.creeLe).slice(0, 10), a.clos)));
    pane.appendChild(tete('Chiffres'));
    if (!tout.length) { pane.appendChild(vide('Les chiffres apparaîtront avec vos premières affaires.')); return; }
    pane.appendChild(stats([[kEuro(somme(gagnees.filter(a => String(a.clos).slice(0, 7) === mois))), 'Gagné ce mois'], [kEuro(vG), 'Gagné sur 12 mois'],
      [clos ? pct(gagnees.length, clos) + ' %' : '–', 'Transformation en nombre'], [vG + vP ? pct(vG, vG + vP) + ' %' : '–', 'Transformation en valeur']]));
    pane.appendChild(stats([[kEuro(somme(ouv)), 'Pipeline en cours'], [kEuro(pond), 'Pipeline pondéré'], [kEuro(somme(carnet)), 'Carnet à livrer'],
      [delais.length ? Math.round(delais.reduce((s, x) => s + x, 0) / delais.length) + ' j' : '–', 'Délai moyen de signature']]));

    // commandes gagnées, mois par mois
    const d0 = versDate(S.debut), serie = [];
    for (let i = 0; i < 13; i++) { const d = new Date(d0.getFullYear(), d0.getMonth() + i, 1); serie.push({ iso: SP.isoDate(d).slice(0, 7), d, v: 0, n: 0 }); }
    gagnees.forEach(a => { const s = serie.find(x => x.iso === String(a.clos).slice(0, 7)); if (s) { s.v += montant(a); s.n++; } });
    const carteMois = h('section', { class: 'card co-carte large' },
      h('div', { class: 'row' }, h('h3', { class: 'grow', text: 'Commandes gagnées par mois' }), h('button', { class: 'btn sm ghost', type: 'button', 'aria-pressed': String(S.tableau), onclick: () => { S.tableau = !S.tableau; dessiner(); } }, S.tableau ? 'Voir le graphique' : 'Voir le tableau')),
      h('p', { class: 'small muted', text: gagnees.length ? 'Montant hors taxes des affaires gagnées. Panier moyen : ' + euro(vG / gagnees.length) + ' sur ' + gagnees.length + ' affaire' + (gagnees.length > 1 ? 's' : '') + '.' : 'Aucune affaire gagnée sur la période.' }),
      S.tableau ? h('div', { class: 'prev' }, h('table', null, h('tr', null, h('th', { text: 'Mois' }), h('th', { text: 'Montant gagné HT' }), h('th', { text: 'Affaires gagnées' })),
        serie.map(s => h('tr', null, h('td', { text: s.d.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }) }), h('td', { text: euro(s.v) }), h('td', { text: String(s.n) }))))) : colonnes(serie));

    // poids des clients dans le chiffre gagné
    const parClient = [...chiffresClients()].map(e => ({ nom: (S.clients.get(e[0]) || {}).nom || (e[1].l[0] || {}).client || 'Client à préciser', v: e[1].ca })).filter(x => x.v > 0).sort((x, y) => y.v - x.v);
    const totalC = parClient.reduce((s, x) => s + x.v, 0), tete8 = parClient.slice(0, 8), reste = parClient.slice(8);
    const lignesC = tete8.map(x => ({ nom: x.nom, v: x.v, texte: pct(x.v, totalC) + ' % · ' + kEuro(x.v) }));
    if (reste.length) { const v = reste.reduce((s, x) => s + x.v, 0); lignesC.push({ nom: reste.length + ' autres clients', v, texte: pct(v, totalC) + ' % · ' + kEuro(v), autre: true }); }
    const n3 = Math.min(3, parClient.length), v3 = parClient.slice(0, 3).reduce((s, x) => s + x.v, 0);
    const carteClients = h('section', { class: 'card co-carte' }, h('h3', { text: 'Poids des clients' }),
      h('p', { class: 'small muted', text: totalC ? (n3 > 1 ? 'Les ' + n3 + ' premiers clients pèsent ' : 'Le premier client pèse ') + pct(v3, totalC) + ' % du chiffre gagné sur douze mois.' : 'Aucune affaire gagnée sur la période.' }),
      totalC ? barres(lignesC) : null);

    // où en est le pipeline, étape par étape
    const carteEtapes = h('section', { class: 'card co-carte' }, h('h3', { text: 'Pipeline par étape' }),
      h('p', { class: 'small muted', text: 'Nombre d\'affaires et montant en jeu à chaque étape.' }),
      barres(ETAPES.map(e => { const l = ouv.filter(a => a.etape === e.id); return { nom: e.nom, v: somme(l), texte: l.length + ' · ' + kEuro(somme(l)) }; })));

    // pourquoi les affaires se perdent
    const motifs = new Map();
    perdues.forEach(a => { const k = a.motif || 'Motif non précisé'; if (!motifs.has(k)) motifs.set(k, { n: 0, v: 0 }); const x = motifs.get(k); x.n++; x.v += montant(a); });
    const cartePertes = h('section', { class: 'card co-carte' }, h('h3', { text: 'Pourquoi les affaires se perdent' }),
      h('p', { class: 'small muted', text: perdues.length ? perdues.length + ' affaire' + (perdues.length > 1 ? 's' : '') + ' perdue' + (perdues.length > 1 ? 's' : '') + ' sur douze mois, pour ' + kEuro(vP) + '.' : 'Aucune affaire perdue sur la période.' }),
      perdues.length ? barres([...motifs].sort((x, y) => y[1].n - x[1].n).map(e => ({ nom: e[0], v: e[1].n, texte: e[1].n + ' · ' + kEuro(e[1].v) })), true) : null);

    pane.appendChild(h('div', { class: 'co-cartes' }, carteMois, carteClients, carteEtapes, cartePertes));
  }
  /* barres classées : un nom, une barre et un chiffre par ligne, toutes alignées */
  function barres(lignes, gris) {
    const max = Math.max(1, ...lignes.map(l => l.v));
    return h('div', { class: 'co-barres' + (gris ? ' gris' : ''), role: 'list' }, lignes.map(l => h('div', { class: 'co-barre' + (l.autre ? ' autre' : ''), role: 'listitem', title: l.nom + ' : ' + l.texte },
      h('span', { class: 'co-b-nom', text: l.nom }), h('span', { class: 'co-b-piste' }, h('i', { style: 'width:' + (100 * l.v / max).toFixed(1) + '%' })), h('span', { class: 'co-b-val', text: l.texte }))));
  }
  /* colonnes par mois : graduations rondes, une étiquette sur le meilleur mois et sur le mois en cours, le détail au survol ou au clavier */
  function colonnes(serie) {
    const max = Math.max(...serie.map(s => s.v)), brut = (max || 3000) / 3, puiss = Math.pow(10, Math.floor(Math.log10(brut))), r = brut / puiss;
    const pasY = (r <= 1 ? 1 : r <= 2 ? 2 : r <= 2.5 ? 2.5 : r <= 5 ? 5 : 10) * puiss, haut = pasY * Math.max(1, Math.ceil(max / pasY));
    const axe = v => v >= 1000 ? SP.fmt(v / 1000, v % 1000 ? 1 : 0) + ' k€' : SP.fmt(v) + ' €';
    const iMax = serie.reduce((k, s, i) => s.v > serie[k].v ? i : k, 0), dernier = serie.length - 1;
    const bulle = h('div', { class: 'co-bulle', 'aria-hidden': 'true' }), plot = h('div', { class: 'co-plot' });
    for (let v = 0; v <= haut + pasY / 2; v += pasY) plot.appendChild(h('span', { class: 'co-trait', style: 'bottom:' + (100 * v / haut).toFixed(2) + '%' }, h('em', { text: v ? axe(v) : '0' })));
    const cols = h('div', { class: 'co-cols' }, serie.map((s, i) => {
      const long = s.d.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }), nb = s.n + (s.n > 1 ? ' affaires gagnées' : ' affaire gagnée'), part = (100 * s.v / haut).toFixed(2);
      const col = h('div', { class: 'co-colonne', tabindex: '0', role: 'img', 'aria-label': long + ' : ' + euro(s.v) + ', ' + nb },
        h('i', { style: 'height:' + part + '%' }, (i === iMax || i === dernier) && s.v ? h('b', { text: kEuro(s.v) }) : null));
      const montrer = () => {
        bulle.replaceChildren(h('b', { text: euro(s.v) }), h('span', { text: long + ' · ' + nb })); bulle.classList.add('on');
        const demi = bulle.offsetWidth / 2, x = col.offsetLeft + col.offsetWidth / 2; // la bulle reste dans le cadre du graphique
        bulle.style.left = Math.max(demi - 46, Math.min(plot.clientWidth - demi, x)) + 'px'; bulle.style.bottom = 'calc(' + part + '% + 12px)';
      };
      const cacher = () => bulle.classList.remove('on');
      col.addEventListener('pointerenter', montrer); col.addEventListener('focus', montrer); col.addEventListener('pointerleave', cacher); col.addEventListener('blur', cacher);
      return col;
    }));
    plot.append(cols, bulle);
    return h('div', { class: 'co-chart' }, plot, h('div', { class: 'co-axe' }, serie.map((s, i) => h('span', { class: i === dernier ? 'auj' : null, text: s.d.toLocaleDateString('fr-FR', { month: 'short' }).replace('.', '') }))));
  }

  /* ---------- reprise de l'existant : imports et exemples ---------- */
  function outils() {
    const m = fenetre({ titre: 'Reprendre l\'existant' });
    const ligne = (ico, t, s, fn) => h('button', { class: 'item', type: 'button', onclick: () => { m.close(); fn(); } },
      h('span', { class: 'co-ico', 'aria-hidden': 'true' }, SP.icon(ico)), h('div', { class: 'grow' }, h('div', { class: 't', text: t }), h('div', { class: 's', text: s })));
    m.body.append(h('div', { class: 'list' },
      ligne('users', 'Importer des prospects', 'Une liste Excel ou CSV : société, contact, téléphone, e-mail, besoin, date de relance.', importerProspects),
      ligne('doc', 'Importer un export de devis', 'N° de devis, date, client, objet, montant HT, état. Un devis déjà importé est mis à jour, jamais créé en double.', importerDevis),
      liste().some(a => a.demo) ? ligne('trash', 'Supprimer les exemples', 'Retire les affaires fictives « Exemple ». Vos vraies données ne sont pas touchées.', supprimerExemples)
        : ligne('target', 'Charger des exemples', 'Des affaires fictives pour découvrir la brique. Elles se suppriment ici, en un geste.', chargerExemples)));
    m.setActions(h('button', { class: 'btn primary', type: 'button', onclick: () => m.close() }, 'Fermer'));
  }
  const siteParDefaut = () => { const p = SP.auth.profil || {}; return SITES[p.site] ? p.site : 'genas'; };
  const devisVide = () => ({ numero: '', date: '', validite: '', remise: 0, lignes: [] });
  function importerProspects() {
    SP.importer({
      titre: 'Importer des prospects',
      aide: 'Une ligne par société. Chaque société nouvelle devient un prospect, avec une affaire à l\'étape « ' + NOM.piste + ' » et sa première action : personne n\'est oublié. Les sociétés déjà connues ne sont pas créées en double.',
      champs: [
        { id: 'nom', label: 'Société', requis: true, alias: ['raison sociale', 'entreprise', 'prospect', 'client', 'societe', '=nom'] },
        { id: 'contact', label: 'Contact', alias: ['interlocuteur', 'nom du contact', 'contact'] },
        { id: 'fonction', label: 'Fonction', alias: ['poste', 'fonction', 'service'] },
        { id: 'tel', label: 'Téléphone', alias: ['telephone', 'tel', 'portable', 'mobile'] },
        { id: 'email', label: 'E-mail', alias: ['email', 'mail', 'courriel', 'e mail'] },
        { id: 'secteur', label: 'Activité', alias: ['secteur', 'activite', 'metier'] },
        { id: 'objet', label: 'Besoin ou commentaire', alias: ['besoin', 'objet', 'projet', 'commentaire', 'note', 'remarque'] },
        { id: 'relance', label: 'Date de relance', alias: ['relance', 'prochaine action', 'rappel', 'a rappeler'] }
      ],
      resume: rows => { const k = new Set(rows.filter(r => r.nom).map(r => SP.norm(r.nom))); return rows.length + ' lignes, soit ' + k.size + ' sociétés distinctes.'; },
      onValide: async (rows, prog) => {
        const auj = SP.today(), maintenant = new Date().toISOString(), profil = SP.auth.profil || {}, vus = new Map(), jobs = [];
        let neufs = 0;
        for (const r of rows) {
          const nom = String(r.nom || '').trim();
          if (!nom) continue;
          let f = vus.get(SP.norm(nom));
          if (!f) {
            const connu = trouverClient(nom);
            f = connu ? { id: connu.id, c: JSON.parse(JSON.stringify(S.clients.get(connu.id))), neuf: false, touche: false } : { id: store.newId(), c: { nom, code: '', points: [], type: 'prospect', contacts: [] }, neuf: true, touche: true };
            vus.set(SP.norm(nom), f); if (f.neuf) neufs++;
          }
          const c = f.c; c.contacts = c.contacts || [];
          if (r.secteur && !c.secteur) { c.secteur = r.secteur; f.touche = true; }
          if ((r.contact || r.tel || r.email) && !c.contacts.some(p => SP.norm(p.nom) === SP.norm(r.contact) && SP.norm(p.email) === SP.norm(r.email))) {
            c.contacts.push({ id: SP.uid(), nom: r.contact || '', fonction: r.fonction || '', tel: r.tel || '', email: r.email || '' }); f.touche = true;
          }
          if (f.neuf && !f.affaire) f.affaire = { titre: r.objet || 'Premier contact', contact: [r.contact, r.tel || r.email].filter(Boolean).join(' · '), relance: SP.parseDate(r.relance) };
        }
        vus.forEach(f => {
          if (f.touche) { f.c.maj = maintenant; jobs.push(() => store.set('clients', f.id, f.c, true)); }
          if (!f.affaire) return;
          const d = { titre: f.affaire.titre, client: f.c.nom, clientId: f.id, contact: f.affaire.contact, etape: 'piste', montant: 0, origine: 'Prospection', site: siteParDefaut(), resp: profil.id || '',
            prochaine: { type: 'appel', date: f.affaire.relance && f.affaire.relance >= auj ? f.affaire.relance : dans(1), note: '' }, devis: devisVide(), creeLe: maintenant, creePar: moi(),
            journal: [{ q: maintenant, t: 'reprise', x: 'Prospect importé.', p: moi() }], etat: 'ouverte', date: auj, maj: maintenant };
          jobs.push(() => store.set('affaires', store.newId(), d, true));
        });
        const ok = await store.batch(jobs, prog);
        return neufs + ' prospect(s) créé(s), ' + (vus.size - neufs) + ' société(s) déjà connue(s)' + (ok < jobs.length ? '. Certaines lignes n\'ont pas pu être enregistrées (accès en écriture nécessaire).' : '. Les nouveaux prospects sont à l\'étape « ' + NOM.piste + ' », avec un appel à passer.');
      }
    });
  }
  function importerDevis() {
    SP.importer({
      titre: 'Importer un export de devis',
      aide: 'Une ligne par devis. Les devis en attente arrivent à l\'étape « Devis envoyé » avec une relance à faire ; les devis acceptés depuis moins de 30 jours entrent dans le carnet de commandes, les plus anciens et les refusés dans l\'historique. Réimporter le même export met les devis à jour.',
      champs: [
        { id: 'numero', label: 'N° de devis', requis: true, alias: ['numero', 'n devis', 'no devis', 'devis', 'reference', 'n piece', 'piece'] },
        { id: 'client', label: 'Client', requis: true, alias: ['raison sociale', 'societe', 'nom client', 'tiers', 'client'] },
        { id: 'date', label: 'Date du devis', alias: ['date devis', 'date piece', 'cree le', 'date'] },
        { id: 'objet', label: 'Objet', alias: ['designation', 'libelle', 'objet', 'description', 'affaire'] },
        { id: 'montant', label: 'Montant HT', alias: ['total ht', 'montant ht', '=ht', 'montant', 'total'] },
        { id: 'etat', label: 'État du devis', alias: ['statut', 'etat', 'situation', 'suite donnee'] },
        { id: 'validite', label: 'Fin de validité', alias: ['validite', 'valable jusqu', 'echeance'] },
        { id: 'contact', label: 'Contact', alias: ['interlocuteur', 'contact'] }
      ],
      resume: rows => { const k = new Set(rows.filter(r => r.numero).map(r => SP.norm(r.numero))); return rows.length + ' lignes, soit ' + k.size + ' devis distincts.'; },
      onValide: async (rows, prog) => {
        const auj = SP.today(), maintenant = new Date().toISOString(), profil = SP.auth.profil || {}, neufs = new Map(), jobs = [];
        let crees = 0, mis = 0;
        for (const r of rows) {
          const num = String(r.numero || '').trim(), nomC = String(r.client || '').trim();
          if (!num || !nomC) continue;
          const id = 'devis-' + SP.norm(num).replace(/ /g, '-'), date = SP.parseDate(r.date) || auj, e = SP.norm(r.etat);
          const gagne = /accept|gagn|command|sign|valid|factur|transform/.test(e), perdu = /refus|perdu|sans suite|annul|abandon|rejet|declin/.test(e);
          let cl = trouverClient(nomC) || neufs.get(SP.norm(nomC));
          if (!cl) { cl = { id: store.newId(), nom: nomC, doc: { nom: nomC, code: '', points: [], type: 'prospect', maj: maintenant } }; neufs.set(SP.norm(nomC), cl); const x = cl; jobs.push(() => store.set('clients', x.id, x.doc, true)); }
          if (gagne && cl.doc) cl.doc.type = 'client';
          const client = cl;
          jobs.push(async () => {
            const ancien = (S && toutes().get(id)) || await store.get('affaires', id);
            const d = Object.assign({ titre: r.objet || 'Devis ' + num, contact: r.contact || '', etape: 'devis', montant: 0, origine: '', site: siteParDefaut(), resp: profil.id || '', creeLe: date + 'T08:00:00.000Z', creePar: moi(), journal: [] }, ancien);
            delete d.id;
            d.client = client.nom; d.clientId = client.id;
            if (r.objet) d.titre = r.objet;
            if (String(r.montant || '').trim()) d.montant = nombre(r.montant);
            d.devis = Object.assign(devisVide(), d.devis, { numero: num, date });
            d.devis.validite = SP.parseDate(r.validite) || d.devis.validite || SP.addDays(date, VALIDITE);
            if (gagne) {
              if (d.etape !== 'gagnee') { d.clos = date; d.soldee = date < SP.addDays(auj, -30); d.commande = { numero: '', date, livraison: '' }; }
              d.etape = 'gagnee'; d.prochaine = null;
            } else if (perdu) {
              if (d.etape !== 'perdue') { d.clos = date; d.motif = d.motif || 'Motif non précisé'; }
              d.etape = 'perdue'; d.prochaine = null;
            } else if (d.etape !== 'negociation') {
              d.etape = 'devis';
              if (!d.prochaine || !d.prochaine.date) { const prevue = ouvre(SP.addDays(date, RELANCE)); d.prochaine = { type: 'relance', date: prevue > auj ? prevue : dans(1), note: '' }; }
            }
            if (!ancien) { noter(d, 'reprise', 'Devis ' + num + ' importé.'); crees++; } else mis++;
            d.etat = etatDe(d); d.date = dateDe(d); d.maj = new Date().toISOString();
            return store.set('affaires', id, d, true);
          });
        }
        const ok = await store.batch(jobs, prog);
        return crees + ' devis créé(s), ' + mis + ' mis à jour, ' + neufs.size + ' nouvelle(s) fiche(s) client' + (ok < jobs.length ? '. Certaines lignes n\'ont pas pu être enregistrées (accès en écriture nécessaire).' : '.');
      }
    });
  }

  /* des affaires fictives, toutes marquées « Exemple », pour découvrir la brique : pipeline, relances, carnet et douze mois de chiffres */
  const EX = ['Mécanique du Val', 'Chaudronnerie Berjallienne', 'Turbines du Rhône', 'Outillage Stéphanois', 'Hydraulique Alpine', 'Machines Savoie', 'Agro Mâconnais', 'Valence Composants', 'Plasturgie de l\'Ain', 'Robotique Est Lyonnais'];
  const EX_OBJETS = ['Caisses export 1200 × 800 × 600, NIMP 15', 'Caisse sur mesure pour broche d\'usinage', 'Palettes renforcées 1200 × 1000', 'Emballage maritime d\'un groupe motopompe', 'Caisses-palettes pliantes, série de 40',
    'Calage et mise en caisse sur site', 'Caisse barrière vapeur pour armoire électrique', 'Conteneurs bois réutilisables'];
  const EX_MAX = 90;
  const idEx = i => 'essai-EX' + String(i + 1).padStart(2, '0');
  async function chargerExemples() {
    const auj = SP.today(), maintenant = new Date().toISOString(), profil = SP.auth.profil || {}, jobs = [], base = versDate(auj);
    let graine = 11, n = 0;
    const alea = () => { graine = (graine * 16807) % 2147483647; return graine / 2147483647; };
    EX.forEach((nom, i) => {
      if (S.clients.has(idEx(i))) return; // déjà là avec le jeu d'essai de Livraison
      const c = { code: 'EX' + String(i + 1).padStart(2, '0'), nom: 'Exemple ' + nom, demo: true, points: [], type: i >= 7 ? 'prospect' : 'client', contacts: [{ id: 'c1', nom: 'Contact fictif', fonction: 'Achats', tel: '', email: '' }], maj: maintenant };
      jobs.push(() => store.set('clients', idEx(i), c, true));
    });
    const creer = (ci, titre, mt, etape, plus) => {
      if (n >= EX_MAX) return;
      const id = 'essai-co-' + (++n), cree = (plus && plus.cree) || SP.addDays(auj, -Math.round(4 + alea() * 24)), q = cree + 'T09:00:00.000Z';
      const d = Object.assign({ titre, client: 'Exemple ' + EX[ci], clientId: idEx(ci), contact: 'Contact fictif', etape, montant: mt, origine: ORIGINES[n % ORIGINES.length], site: n % 3 ? 'genas' : 'saint-priest', resp: profil.id || '', demo: true,
        devis: devisVide(), prochaine: null, creeLe: q, creePar: 'Exemple', journal: [{ q, t: 'creation', x: 'Affaire d\'exemple.', p: 'Exemple' }] }, plus);
      delete d.cree;
      d.etat = etatDe(d); d.date = dateDe(d); d.maj = maintenant;
      jobs.push(() => store.set('affaires', id, d, true));
    };
    const dv = (num, jours, lignes) => ({ numero: 'EX-' + num, date: SP.addDays(auj, -jours), validite: SP.addDays(auj, VALIDITE - jours), remise: 0, lignes: lignes || [] });
    const act = (type, date, note) => ({ type, date, note: note || '' });
    // le pipeline du moment
    creer(7, 'Caisses export pour machines d\'assemblage', 0, 'piste', { prochaine: act('appel', auj, 'Rappeler le responsable des achats') });
    creer(8, 'Palettes renforcées 1200 × 1000, besoin annuel', 6400, 'piste', { prochaine: act('email', dans(3)) });
    creer(6, 'Palettes sur mesure pour une ligne d\'embouteillage', 5200, 'piste', { cree: SP.addDays(auj, -40), prochaine: act('appel', SP.addDays(auj, -21)) });
    creer(1, 'Caisse sur mesure pour cuve inox de 3 m', 4800, 'chiffrage', { prochaine: act('tache', dans(1), 'Chiffrer avec le bureau d\'études') });
    creer(4, 'Calage et mise en caisse sur site, 2 jours', 3900, 'chiffrage', { prochaine: act('visite', dans(5), 'Relevé des cotes chez le client') });
    creer(0, '12 caisses export 1200 × 800 × 600, NIMP 15', 9600, 'devis', { devis: dv('2613', 9, [{ des: 'Caisse export 1200 × 800 × 600, NIMP 15', qte: 12, pu: 720, rem: 0 }, { des: 'Calage mousse sur mesure', qte: 12, pu: 80, rem: 0 }]), prochaine: act('relance', SP.addDays(auj, -2)) });
    creer(2, 'Emballage maritime d\'un rotor de turbine', 38500, 'devis', { devis: dv('2611', 6), prochaine: act('relance', dans(1)) });
    creer(9, 'Caisses-palettes pliantes, série de 40', 14200, 'devis', { cree: SP.addDays(auj, -45), devis: dv('2598', 36), prochaine: act('relance', SP.addDays(auj, -6), 'Devis à réactualiser') });
    creer(3, 'Conteneurs bois réutilisables pour outillages', 21700, 'negociation', { devis: dv('2604', 12), prochaine: act('appel', auj, 'Réponse attendue sur le prix par série') });
    creer(5, 'Caisse barrière vapeur pour armoire électrique', 7300, 'negociation', { devis: dv('2609', 9), prochaine: act('relance', dans(2)) });
    // le carnet de commandes
    creer(0, '8 caisses pour centres d\'usinage', 11800, 'gagnee', { clos: SP.addDays(auj, -4), devis: dv('2590', 20, [{ des: 'Caisse pour centre d\'usinage 2400 × 1800 × 2100', qte: 8, pu: 1475, rem: 0 }]), commande: { numero: 'CDE-4471', date: SP.addDays(auj, -4), livraison: dans(12) } });
    creer(2, 'Caisse maritime pour alternateur', 24600, 'gagnee', { clos: SP.addDays(auj, -9), devis: dv('2577', 30), commande: { numero: 'CDE-4458', date: SP.addDays(auj, -9), livraison: dans(6) } });
    creer(4, 'Palettes spéciales 1500 × 1200, lot de 60', 5400, 'gagnee', { clos: SP.addDays(auj, -2), devis: dv('2601', 15), commande: { numero: '', date: SP.addDays(auj, -2), livraison: '' } });
    // douze mois d'historique : quelques clients font l'essentiel du chiffre
    const poids = [30, 22, 14, 10, 8, 6, 4], somP = poids.reduce((s, x) => s + x, 0);
    const tirer = () => { let x = alea() * somP; for (let i = 0; i < poids.length; i++) { x -= poids[i]; if (x <= 0) return i; } return 0; };
    for (let m = 12; m >= 0; m--) {
      const nb = m === 0 ? 1 : 2 + Math.floor(alea() * 2.4);
      for (let k = 0; k < nb; k++) {
        const clos = SP.isoDate(new Date(base.getFullYear(), base.getMonth() - m, m === 0 ? Math.max(1, base.getDate() - 1 - k) : 3 + Math.floor(alea() * 23)));
        if (clos > auj) continue;
        const ci = tirer(), mt = Math.round((2500 + alea() * alea() * 30000) / 100) * 100, delai = 8 + Math.floor(alea() * 30);
        creer(ci, EX_OBJETS[(m + k + ci) % EX_OBJETS.length], mt, 'gagnee', { cree: SP.addDays(clos, -delai), clos, soldee: true, soldeeLe: clos,
          devis: { numero: 'EX-' + (2000 + n), date: SP.addDays(clos, -Math.floor(delai / 2)), validite: SP.addDays(clos, 15), remise: 0, lignes: [] }, commande: { numero: 'CDE-' + (4000 + n), date: clos, livraison: '' } });
      }
      if (m % 2 === 0 || alea() < 0.3) {
        const clos = SP.isoDate(new Date(base.getFullYear(), base.getMonth() - m, 2 + Math.floor(alea() * 20)));
        if (clos <= auj) creer(m % 3 ? tirer() : 7 + (m % 3), EX_OBJETS[(m * 3) % EX_OBJETS.length], Math.round((1800 + alea() * 16000) / 100) * 100, 'perdue', { cree: SP.addDays(clos, -(12 + Math.floor(alea() * 25))), clos, motif: MOTIFS[Math.floor(alea() * 5)],
          devis: { numero: 'EX-' + (2000 + n), date: SP.addDays(clos, -10), validite: SP.addDays(clos, 20), remise: 0, lignes: [] } });
      }
    }
    const ok = await store.batch(jobs);
    SP.toast(ok < jobs.length ? 'Exemples incomplets : accès en écriture nécessaire.' : 'Exemples chargés : ' + n + ' affaires fictives, à supprimer depuis le bouton d\'import.', ok < jobs.length);
  }
  async function supprimerExemples() {
    if (!await SP.confirm('Supprimer les affaires « Exemple » ? Vos vraies données ne sont pas touchées.', 'Supprimer les exemples', true)) return;
    const jobs = [];
    for (let i = 1; i <= EX_MAX; i++) jobs.push(() => store.remove('affaires', 'essai-co-' + i));
    Object.keys(S.fabs).forEach(k => S.fabs[k].forEach((f, id) => { if (String(f.affaire || '').indexOf('essai-co-') === 0) jobs.push(() => store.remove('fabrications', id)); }));
    EX.forEach((x, i) => { const c = S.clients.get(idEx(i)); if (c && c.demo && !(c.points || []).length) jobs.push(() => store.remove('clients', idEx(i))); });
    await store.batch(jobs);
    if (S) { for (let i = 1; i <= EX_MAX; i++) ranger('essai-co-' + i, null); dessiner(); }
    SP.toast('Exemples supprimés.');
  }

  SP.registerApp({ id: 'commercial', nom: 'Commercial', icone: 'euro', etat: 'actif', desc: 'Affaires en cours, relances, devis, carnet de commandes et poids des clients.', mount });
})();
