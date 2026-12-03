const STORAGE_KEY = 'materiel-iut-demo-v1';
const app = document.querySelector('#app');
const sessionArea = document.querySelector('#session-area');
const cameraInput = document.querySelector('#camera-input');
const toast = document.querySelector('#toast');
let photoData = '';
let toastTimer;

const initialState = () => ({
  people: [],
  items: [],
  logs: [],
  rooms: ['LIBRE', 'B21', 'B15'],
  settings: { guestsBlocked: false, approvalRequired: false, maintenance: false, allowedIds: [] },
  reports: [],
  user: null,
  adminDemo: false
});
function loadState() {
  try { return { ...initialState(), ...JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') }; }
  catch { return initialState(); }
}
let state = loadState();
function save() { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const currentRole = () => state.user?.role || (state.adminDemo ? 'admin' : 'guest');
const roleNames = { admin: 'Administrateur', professor: 'Professeur', student: 'Étudiant', guest: 'Invité' };
const canManage = () => ['admin','professor'].includes(currentRole());
const canAdmin = () => currentRole() === 'admin';
const makeId = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`);
const stamp = () => new Date().toISOString();
const fmt = value => new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(value));
const isToday = value => new Date(value).toDateString() === new Date().toDateString();
function notify(message) { toast.textContent = message; toast.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => toast.classList.remove('show'), 2800); }
function addLog(action, item, person = state.user?.name || 'Invité') {
  state.logs.unshift({ id: makeId(), action, item: item.name || '????', room: item.room || '????', person, at: stamp() });
}
function roleBadge(role) { return `<span class="badge badge-${escapeHtml(role)}">${escapeHtml(roleNames[role] || role)}</span>`; }
function isApproved() { return !state.settings.approvalRequired || state.user?.approved || canManage(); }

function render() {
  sessionArea.innerHTML = state.user || state.adminDemo
    ? `<span class="user-chip">${escapeHtml(state.user?.name || 'Mode démonstration')} · ${roleBadge(currentRole())}</span><button class="button button-quiet button-small" data-action="logout">Quitter</button>`
    : '';
  if (state.settings.maintenance && !canAdmin()) { renderMaintenance(); return; }
  if (!state.user && !state.adminDemo) { renderWelcome(); return; }
  if (!isApproved()) { renderPending(); return; }
  renderDashboard();
}
function renderWelcome() {
  app.innerHTML = `<section class="welcome-grid">
    <div class="welcome-copy"><span class="eyebrow">IUT · gestion du matériel</span><h1>Le matériel, au bon endroit.</h1><p>Signalez un emprunt en quelques secondes, retrouvez les objets sortis et indiquez leur retour.</p>
      <div class="feature-list"><span>📸 Photo facultative</span><span>🕒 Horodatage automatique</span><span>📍 Tri par salle</span></div>
      <div class="notice notice-warning"><strong>Prototype de démonstration</strong><br>Cette version GitHub Pages n'a pas de serveur : comptes, rôles et données ne sont pas sécurisés et ne sont visibles que dans ce navigateur.</div>
    </div>
    <div class="card entry-card"><h2>Bienvenue</h2><p class="muted">Indiquez le nom à afficher sur vos actions.</p>
      <form id="guest-form" class="stack"><label for="guest-name">Votre nom</label><input id="guest-name" name="name" maxlength="60" required autocomplete="name" placeholder="Ex. Alex">
        <button class="button button-primary" type="submit">Continuer en invité</button></form>
      <div class="divider"><span>ou</span></div>
      <button class="button button-secondary full" data-action="show-register">Créer un compte étudiant</button>
      <button class="button button-quiet full" data-action="show-login">Se connecter</button>
      <button class="button button-demo full" data-action="demo-admin">Explorer la démo administrateur</button>
      <p class="tiny muted">Aucun compte ni renseignement personnel n'est fourni avec le site.</p>
    </div>
  </section>`;
}
function renderForm(kind) {
  const register = kind === 'register';
  app.innerHTML = `<section class="narrow"><button class="text-button" data-action="home">← Retour</button><div class="card form-card"><span class="eyebrow">${register ? 'Nouveau compte' : 'Connexion locale'}</span><h1>${register ? 'Créer un compte étudiant' : 'Se connecter'}</h1>
    <p class="muted">${register ? 'Dans ce prototype, le compte est enregistré uniquement dans ce navigateur, sans mot de passe.' : 'Entrez le nom utilisé lors de la création du compte sur cet appareil.'}</p>
    <form id="account-form" class="stack"><label for="account-name">Nom à afficher</label><input id="account-name" name="name" maxlength="60" required autocomplete="name" placeholder="Votre nom">
    ${register ? '<label for="campus-id">Identifiant autorisé (facultatif)</label><input id="campus-id" name="campusId" maxlength="60" placeholder="Identifiant fourni par l’IUT"><p class="tiny muted">La validation réelle d’un identifiant nécessite un serveur.</p>' : ''}
    <button class="button button-primary" type="submit">${register ? 'Créer mon compte étudiant' : 'Se connecter'}</button></form></div></section>`;
}
function renderMaintenance() {
  app.innerHTML = `<section class="narrow"><div class="card centered"><div class="maintenance-icon">🔧</div><span class="eyebrow">Maintenance</span><h1>Le site est temporairement indisponible</h1><p class="muted">Un administrateur a activé le mode maintenance. Seul un administrateur connecté peut continuer.</p><button class="button button-secondary" data-action="demo-admin">Accès démo administrateur</button></div></section>`;
}
function renderPending() {
  app.innerHTML = `<section class="narrow"><div class="card centered"><div class="maintenance-icon">⏳</div><h1>Compte en attente de validation</h1><p class="muted">Un professeur doit approuver ce compte avant l'accès aux fonctions du site.</p><button class="button button-quiet" data-action="logout">Quitter</button></div></section>`;
}
function renderDashboard() {
  const role = currentRole();
  const logs = role === 'student' ? state.logs.filter(log => isToday(log.at)) : state.logs;
  const rooms = [...new Set(state.items.filter(item => item.status === 'out').map(item => item.room || '????'))];
  app.innerHTML = `<section class="dashboard-head"><div><span class="eyebrow">Tableau de bord · ${escapeHtml(roleNames[role])}</span><h1>Bonjour${state.user?.name ? `, ${escapeHtml(state.user.name)}` : ''} 👋</h1><p class="muted">Déclarez un emprunt ou enregistrez le retour d'un objet.</p></div><div class="head-count"><strong>${state.items.filter(item => item.status === 'out').length}</strong><span>objet(s) sorti(s)</span></div></section>
    ${state.settings.guestsBlocked && role === 'guest' ? '<div class="notice notice-warning">Les invités sont temporairement bloqués. Connectez-vous avec un compte étudiant.</div>' : ''}
    <section class="card borrow-card"><div class="borrow-icon">📷</div><div class="borrow-content"><h2>Vous prenez du matériel ?</h2><p class="muted">Une photo est facultative. Le nom, la salle et l'heure peuvent être ajoutés ci-dessous.</p>
      <form id="take-form" class="take-form"><label class="field"><span>Nom du matériel <em>facultatif</em></span><input name="itemName" maxlength="100" placeholder="Ex. Multimètre"></label><label class="field"><span>Salle <em>facultatif</em></span><select name="room"><option value="">Choisir une salle</option>${state.rooms.map(room => `<option>${escapeHtml(room)}</option>`).join('')}</select></label>
      <button type="button" class="button button-secondary photo-button" data-action="photo">${photoData ? '✓ Photo ajoutée' : '📷 Ajouter une photo'}</button><button class="button button-primary take-submit" type="submit">Signaler le matériel pris</button><div id="photo-preview" class="photo-preview">${photoData ? `<img src="${photoData}" alt="Aperçu de la photo">` : ''}</div></form></div></section>
    <section class="section-block"><div class="section-heading"><div><span class="eyebrow">En cours</span><h2>Matériel actuellement pris</h2></div><label class="filter-label">Filtrer par salle<select id="room-filter"><option value="">Toutes les salles</option>${rooms.map(room => `<option>${escapeHtml(room)}</option>`).join('')}</select></label></div><div id="items-list" class="item-grid"></div></section>
    <section class="section-block"><div class="section-heading"><div><span class="eyebrow">Historique</span><h2>${role === 'student' ? 'Activité du jour' : 'Journaux d’activité'}</h2></div>${canManage() ? '<input id="log-search" class="search-input" placeholder="Rechercher nom, objet, salle…" aria-label="Rechercher dans les journaux">' : '<span class="muted tiny">' + (role === 'student' ? 'Journaux du jour' : 'Historique récent') + '</span>'}</div><div id="logs-list" class="table-wrap"></div></section>
    ${canManage() ? renderReports() : ''}${canManage() ? renderManagement() : ''}`;
  renderItems(); renderLogs();
}
function renderItems() {
  const wrap = document.querySelector('#items-list'); if (!wrap) return;
  const filter = document.querySelector('#room-filter')?.value || '';
  const items = state.items.filter(item => item.status === 'out' && (!filter || (item.room || '????') === filter));
  wrap.innerHTML = items.length ? items.map(item => `<article class="item-card">${item.photo ? `<img class="item-photo" src="${item.photo}" alt="Photo de ${escapeHtml(item.name)}">` : '<div class="item-photo placeholder-photo">📦</div>'}<div class="item-info"><div class="item-title"><h3>${escapeHtml(item.name || '????')}</h3><span class="room-pill">${escapeHtml(item.room || '????')}</span></div><p>Pris par <strong>${escapeHtml(item.takenBy)}</strong></p><p class="tiny muted">${fmt(item.takenAt)}</p><button class="button button-return" data-action="return" data-id="${escapeHtml(item.id)}">✓ Indiquer comme rangé</button></div></article>`).join('') : '<div class="empty-state">Aucun objet sorti pour ce filtre. Tout est rangé ! ✨</div>';
}
function renderLogs() {
  const wrap = document.querySelector('#logs-list'); if (!wrap) return;
  const query = document.querySelector('#log-search')?.value.toLowerCase() || '';
  const logs = (currentRole() === 'student' ? state.logs.filter(log => isToday(log.at)) : state.logs).filter(log => `${log.action} ${log.item} ${log.room} ${log.person}`.toLowerCase().includes(query));
  wrap.innerHTML = logs.length ? `<table><thead><tr><th>Action</th><th>Matériel</th><th>Salle</th><th>Personne</th><th>Date et heure</th>${canManage() ? '<th>Signaler</th>' : ''}</tr></thead><tbody>${logs.map(log => `<tr><td><span class="action-dot ${log.action === 'Pris' ? 'dot-out' : 'dot-in'}"></span>${escapeHtml(log.action)}</td><td>${escapeHtml(log.item)}</td><td>${escapeHtml(log.room)}</td><td>${escapeHtml(log.person)}</td><td>${fmt(log.at)}</td>${canManage() ? `<td><button class="icon-button" title="Épingler un signalement" aria-label="Signaler cette ligne" data-action="report-log" data-id="${escapeHtml(log.id)}">⚑</button></td>` : ''}</tr>`).join('')}</tbody></table>` : '<div class="empty-state">Aucune activité à afficher.</div>';
}
function renderReports() {
  return `<section class="section-block"><div class="section-heading"><div><span class="eyebrow">Épinglés</span><h2>Signalements visibles par l'équipe</h2></div></div><div class="report-list">${state.reports.length ? state.reports.map(report => `<article class="report-card"><span class="report-flag">⚑</span><div><strong>${escapeHtml(report.title)}</strong><p class="tiny muted">${escapeHtml(report.details)} · ${fmt(report.at)} · par ${escapeHtml(report.by)}</p></div>${canAdmin() ? `<button class="icon-button" aria-label="Retirer le signalement" data-action="delete-report" data-id="${escapeHtml(report.id)}">×</button>` : ''}</article>`).join('') : '<div class="empty-state">Aucun signalement épinglé.</div>'}</div>
  <form id="report-form" class="inline-form"><input name="title" required maxlength="100" placeholder="Titre du signalement"><input name="details" maxlength="240" placeholder="Détails"><button class="button button-secondary" type="submit">Épingler</button></form></section>`;
}
function renderManagement() {
  const people = state.people;
  return `<details class="management-panel"><summary>Outils de gestion · ${escapeHtml(roleNames[currentRole()])}</summary><div class="management-grid">
    <section class="manage-card"><h3>Salles</h3><p class="tiny muted">Salles disponibles au moment d'un emprunt.</p><div class="room-chips">${state.rooms.map(room => `<span>${escapeHtml(room)}${canAdmin() ? `<button data-action="delete-room" data-room="${escapeHtml(room)}" aria-label="Supprimer ${escapeHtml(room)}">×</button>` : ''}</span>`).join('')}</div>${canManage() ? '<form id="room-form" class="inline-form"><input name="room" maxlength="30" required placeholder="Nouvelle salle"><button class="button button-secondary" type="submit">Ajouter</button></form>' : ''}</section>
    <section class="manage-card"><h3>Accès & protections</h3><label class="toggle-row"><span>Bloquer l'accès aux invités</span><input type="checkbox" data-setting="guestsBlocked" ${state.settings.guestsBlocked ? 'checked' : ''} ${canAdmin() ? '' : 'disabled'}></label><label class="toggle-row"><span>Approbation professeur obligatoire</span><input type="checkbox" data-setting="approvalRequired" ${state.settings.approvalRequired ? 'checked' : ''} ${canAdmin() ? '' : 'disabled'}></label>${canAdmin() ? `<label class="toggle-row danger-row"><span>Mode maintenance (sauf administrateur)</span><input type="checkbox" data-setting="maintenance" ${state.settings.maintenance ? 'checked' : ''}></label><form id="allow-form" class="inline-form"><input name="id" maxlength="60" placeholder="Identifiant autorisé"><button class="button button-secondary" type="submit">Ajouter</button></form><div class="tiny muted">Identifiants autorisés : ${state.settings.allowedIds.length ? state.settings.allowedIds.map(escapeHtml).join(', ') : 'aucun'}</div>` : '<p class="tiny muted">La modification de ces protections est réservée à l’administrateur.</p>'}</section>
    <section class="manage-card wide-card"><h3>Comptes locaux</h3><p class="tiny muted">Les rôles de cette démonstration ne sont pas des autorisations sécurisées.</p>${people.length ? `<div class="people-list">${people.map(person => `<div class="person-row"><span><strong>${escapeHtml(person.name)}</strong> ${roleBadge(person.role)} ${person.approved ? '' : '<span class="badge badge-pending">À valider</span>'} ${person.blocked ? '<span class="badge badge-blocked">Bloqué</span>' : ''}</span><span class="person-actions">${!person.approved ? `<button class="text-button" data-action="approve" data-id="${escapeHtml(person.id)}">Approuver</button>` : ''}${canAdmin() ? `<select data-person-role="${escapeHtml(person.id)}" aria-label="Rôle de ${escapeHtml(person.name)}">${['student','professor','admin'].map(r => `<option value="${r}" ${person.role === r ? 'selected' : ''}>${roleNames[r]}</option>`).join('')}</select><button class="text-button danger-text" data-action="block" data-id="${escapeHtml(person.id)}">${person.blocked ? 'Débloquer' : 'Bloquer'}</button>` : ''}</span></div>`).join('')}</div>` : '<p class="muted">Aucun compte créé sur cet appareil.</p>'}</section>
  </div></details><div class="notice notice-info"><strong>Mode démonstration :</strong> les réglages ci-dessus sont enregistrés uniquement sur cet appareil. Ils ne protègent pas un site public.</div>`;
}

app.addEventListener('submit', event => {
  event.preventDefault(); const form = event.target; const data = new FormData(form);
  if (form.id === 'guest-form') { const name = String(data.get('name') || '').trim(); if (name) { state.user = { name, role: 'guest' }; state.adminDemo = false; save(); render(); } }
  if (form.id === 'account-form') {
    const name = String(data.get('name') || '').trim(); if (!name) return;
    if (form.dataset.kind === 'register') {
      const campusId = String(data.get('campusId') || '').trim();
      if (state.settings.allowedIds.length && !state.settings.allowedIds.includes(campusId)) { notify('Identifiant non autorisé dans cette démo.'); return; }
      let person = state.people.find(p => p.name.toLowerCase() === name.toLowerCase());
      if (!person) { person = { id: makeId(), name, role: 'student', approved: !state.settings.approvalRequired, blocked: false }; state.people.push(person); }
      state.user = { id: person.id, name: person.name, role: person.role, approved: person.approved, blocked: person.blocked };
    } else {
      const person = state.people.find(p => p.name.toLowerCase() === name.toLowerCase());
      if (!person) { notify('Compte introuvable sur cet appareil.'); return; }
      if (person.blocked) { notify('Ce compte est bloqué dans cette démo.'); return; }
      state.user = { id: person.id, name: person.name, role: person.role, approved: person.approved, blocked: person.blocked };
    }
    state.adminDemo = false; save(); render();
  }
  if (form.id === 'take-form') {
    if (state.settings.guestsBlocked && currentRole() === 'guest') { notify('Les invités sont bloqués.'); return; }
    const item = { id: makeId(), name: String(data.get('itemName') || '').trim() || '????', room: String(data.get('room') || '').trim() || '????', takenBy: state.user?.name || 'Invité', takenAt: stamp(), status: 'out', photo: photoData };
    state.items.unshift(item); addLog('Pris', item); photoData = ''; save(); render(); notify('Emprunt enregistré. Merci !');
  }
  if (form.id === 'room-form') { const room = String(data.get('room') || '').trim(); if (room && !state.rooms.some(r => r.toLowerCase() === room.toLowerCase())) { state.rooms.push(room); save(); render(); } }
  if (form.id === 'allow-form') { const id = String(data.get('id') || '').trim(); if (id && !state.settings.allowedIds.includes(id)) { state.settings.allowedIds.push(id); save(); render(); } }
  if (form.id === 'report-form') { const title = String(data.get('title') || '').trim(); const details = String(data.get('details') || '').trim() || 'Aucun détail'; if (title) { state.reports.unshift({ id: makeId(), title, details, by: state.user?.name || 'Administrateur', at: stamp() }); save(); render(); } }
});
app.addEventListener('input', event => { if (event.target.id === 'log-search') renderLogs(); });
app.addEventListener('change', event => {
  if (event.target.id === 'room-filter') renderItems();
  if (event.target.dataset.setting && canAdmin()) { state.settings[event.target.dataset.setting] = event.target.checked; save(); render(); }
  if (event.target.dataset.personRole && canAdmin()) { const person = state.people.find(p => p.id === event.target.dataset.personRole); if (person) { person.role = event.target.value; save(); render(); } }
});
app.addEventListener('click', event => {
  const button = event.target.closest('[data-action]'); if (!button) return;
  const action = button.dataset.action;
  if (action === 'show-register' || action === 'show-login') { renderForm(action === 'show-register' ? 'register' : 'login'); const form = document.querySelector('#account-form'); form.dataset.kind = action === 'show-register' ? 'register' : 'login'; }
  if (action === 'home') renderWelcome();
  if (action === 'demo-admin') { state.user = null; state.adminDemo = true; save(); render(); notify('Mode démo : les fonctions ne sont pas sécurisées.'); }
  if (action === 'logout') { state.user = null; state.adminDemo = false; photoData = ''; save(); render(); }
  if (action === 'photo') cameraInput.click();
  if (action === 'return') { const item = state.items.find(i => i.id === button.dataset.id && i.status === 'out'); if (item) { item.status = 'returned'; item.returnedBy = state.user?.name || 'Invité'; item.returnedAt = stamp(); addLog('Rangé', item, item.returnedBy); save(); render(); notify('Retour enregistré.'); } }
  if (action === 'report-log') { const log = state.logs.find(l => l.id === button.dataset.id); if (log) { state.reports.unshift({ id: makeId(), title: `Journal : ${log.action} — ${log.item}`, details: `${log.person} · ${log.room} · ${fmt(log.at)}`, by: state.user?.name || 'Professeur', at: stamp() }); save(); render(); notify('Signalement épinglé.'); } }
  if (action === 'delete-report' && canAdmin()) { state.reports = state.reports.filter(r => r.id !== button.dataset.id); save(); render(); }
  if (action === 'approve' && canManage()) { const p = state.people.find(x => x.id === button.dataset.id); if (p) { p.approved = true; if (state.user?.id === p.id) state.user.approved = true; save(); render(); } }
  if (action === 'block' && canAdmin()) { const p = state.people.find(x => x.id === button.dataset.id); if (p) { p.blocked = !p.blocked; if (state.user?.id === p.id && p.blocked) state.user = null; save(); render(); } }
  if (action === 'delete-room' && canAdmin()) { state.rooms = state.rooms.filter(r => r !== button.dataset.room); save(); render(); }
});
cameraInput.addEventListener('change', () => {
  const file = cameraInput.files?.[0]; if (!file) return;
  if (!file.type.startsWith('image/')) { notify('Choisissez un fichier image.'); return; }
  if (file.size > 2 * 1024 * 1024) { notify('Image trop volumineuse (2 Mo maximum).'); cameraInput.value = ''; return; }
  const reader = new FileReader(); reader.onload = () => { photoData = String(reader.result); const preview = document.querySelector('#photo-preview'); if (preview) preview.innerHTML = `<img src="${photoData}" alt="Aperçu de la photo">`; const button = document.querySelector('[data-action="photo"]'); if (button) button.textContent = '✓ Photo ajoutée'; }; reader.readAsDataURL(file);
});
render();
