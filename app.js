import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './supabase-config.js';

// Keep one verified log entry per equipment item. The list is refreshed in-place;
// verification and deletion never return the user to the Add tab.
const db = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
});

const app = document.querySelector('#app');
const sessionArea = document.querySelector('#session-area');
const toast = document.querySelector('#toast');
const cameraInput = document.querySelector('#camera-input');
const busyElements = new WeakSet();

const roleNames = {
  admin: 'Administrateur',
  professor: 'Professeur',
  student: 'Étudiant',
  pending_student: 'Étudiant en attente',
  guest: 'Invité'
};
const tabNames = {
  add: 'Ajout Matériel',
  items: 'Matériel Pris',
  logs: 'Log',
  protection: 'Protection',
  admin: 'Administrateur'
};

let user = null;
let profile = null;
let settings = {};
let rooms = [];
let items = [];
let logs = [];
let people = [];
let reports = [];
let photoFile = null;
let photoUrl = '';
let authMode = 'guest';
let currentTab = 'add';
let toastTimer;

const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[c]));
const role = () => profile?.role || 'guest';
const isAdmin = () => role() === 'admin';
const isStaff = () => ['admin', 'professor'].includes(role());
const isActive = () => Boolean(profile && profile.approved && !profile.blocked);
const today = value => value && new Date(value).toDateString() === new Date().toDateString();
const dateText = value => value
  ? new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(value))
  : '—';

function notify(message) {
  toast.textContent = message;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 3500);
}
function showError(error) {
  console.error(error);
  notify(error?.message || 'Une erreur est survenue.');
}
function badge(value) {
  return `<span class="badge badge-${esc(value)}">${esc(roleNames[value] || value)}</span>`;
}
function tabsForRole() {
  const tabs = [['add', tabNames.add], ['items', tabNames.items]];
  if (role() !== 'guest') tabs.push(['logs', tabNames.logs]);
  if (isStaff()) tabs.push(['protection', tabNames.protection]);
  if (isAdmin()) tabs.push(['admin', tabNames.admin]);
  return tabs;
}

async function loadData() {
  const session = await db.auth.getSession();
  user = session.data.session?.user || null;
  if (!user) return;

  const [profileResult, settingsResult, roomsResult, itemsResult, logsResult] = await Promise.all([
    db.from('profiles').select('*').eq('id', user.id).single(),
    db.from('site_settings').select('*').eq('id', 1).single(),
    db.from('rooms').select('*').order('name'),
    db.from('items').select('*').eq('status', 'out').order('taken_at', { ascending: false }),
    db.from('logs').select('*, borrower:profiles!logs_actor_id_fkey(display_name), returner:profiles!logs_returned_by_fkey(display_name)').order('created_at', { ascending: false }).limit(1000)
  ]);
  for (const result of [profileResult, settingsResult, roomsResult, itemsResult, logsResult]) {
    if (result.error) throw result.error;
  }

  profile = profileResult.data;
  settings = settingsResult.data;
  rooms = roomsResult.data || [];
  items = itemsResult.data || [];
  logs = logsResult.data || [];

  if (isStaff()) {
    const [peopleResult, reportsResult] = await Promise.all([
      db.from('profiles').select('*').neq('role', 'guest').order('created_at', { ascending: false }),
      db.from('reports').select('*, reporter:profiles!reports_created_by_fkey(display_name)').order('created_at', { ascending: false })
    ]);
    if (peopleResult.error) throw peopleResult.error;
    if (reportsResult.error) throw reportsResult.error;
    people = peopleResult.data || [];
    reports = reportsResult.data || [];
  } else {
    people = [];
    reports = [];
  }
}

function renderAuth() {
  const modes = [['guest', 'Invité'], ['register', 'Créer un compte'], ['login', 'Se connecter']];
  const guest = authMode === 'guest';
  const register = authMode === 'register';
  app.innerHTML = `<section class="auth-page"><div class="auth-card">
    <div class="auth-heading"><span class="eyebrow">Gestion du matériel</span><h1>${guest ? 'Accès invité' : register ? 'Créer un compte' : 'Connexion'}</h1><p>${guest ? 'Continuer sans compte' : register ? 'Créez votre accès étudiant.' : 'Accédez à votre espace matériel.'}</p></div>
    <div class="auth-tabs" role="tablist">${modes.map(([value, label]) => `<button type="button" class="auth-tab ${authMode === value ? 'active' : ''}" data-action="auth-mode" data-mode="${value}" role="tab" aria-selected="${authMode === value}">${label}</button>`).join('')}</div>
    ${guest ? `<form id="guest-form" class="auth-form"><label for="guest-name">Votre nom :</label><input id="guest-name" name="username" type="text" maxlength="60" required autocomplete="username" placeholder="Ex. Alex"><p class="form-hint">Votre nom sera associé aux emprunts enregistrés.</p><button class="button button-primary full" type="submit">Continuer en invité</button></form>` : `<form id="auth-form" data-kind="${authMode}" class="auth-form"><label for="email">Adresse e-mail</label><input id="email" name="email" type="email" maxlength="100" required autocomplete="email" placeholder="vous@exemple.fr"><label for="password">Mot de passe</label><input id="password" name="password" type="password" minlength="8" required autocomplete="${register ? 'new-password' : 'current-password'}" placeholder="8 caractères minimum">${register ? '<p class="form-hint">Votre compte sera en attente de vérification.</p>' : ''}<button class="button button-primary full" type="submit">${register ? 'Créer mon compte étudiant' : 'Se connecter'}</button></form>`}
    <p class="auth-footnote">Données hébergées par Supabase</p>
  </div></section>`;
}

function renderStatus(title, message) {
  app.innerHTML = `<section class="status-shell"><div class="status-card"><div class="status-mark"></div><span class="eyebrow">Espace matériel</span><h1>${esc(title)}</h1><p>${esc(message)}</p><button type="button" class="button button-secondary" data-action="logout">Quitter</button></div></section>`;
}

function render() {
  sessionArea.innerHTML = user ? `<span class="user-chip">${esc(profile?.display_name || user.email || 'Invité')} ${badge(role())}</span><button type="button" class="button button-quiet button-small" data-action="logout">Quitter</button>` : '';
  if (!user) { renderAuth(); return; }
  if (settings.maintenance && !isAdmin()) { renderStatus('Maintenance en cours', 'Le site est temporairement indisponible.'); return; }
  if (profile?.blocked) { renderStatus('Accès désactivé', 'Ce compte est bloqué.'); return; }
  if (!isActive()) { renderStatus('Vérification du compte en cours', 'Un professeur ou un administrateur doit vérifier votre compte.'); return; }

  const tabs = tabsForRole();
  if (!tabs.some(([key]) => key === currentTab)) currentTab = 'add';
  app.innerHTML = `<nav class="main-tabs" aria-label="Navigation principale">${tabs.map(([key, label]) => `<button type="button" class="main-tab ${currentTab === key ? 'selected' : ''}" data-action="tab" data-tab="${key}" aria-current="${currentTab === key ? 'page' : 'false'}">${label}${key === 'logs' && isStaff() && reports.length ? ` <span class="tab-count">${reports.length}</span>` : ''}</button>`).join('')}</nav><div id="tab-content" class="tab-content"></div>`;
  renderTab();
}

function renderTab() {
  const panel = document.querySelector('#tab-content');
  if (!panel) return;
  const renderers = { add: renderAddTab, items: renderItemsTab, logs: renderLogsTab, protection: renderProtectionTab, admin: renderAdminTab };
  panel.innerHTML = renderers[currentTab]?.() || '';
  if (currentTab === 'items') loadItemCards();
  if (currentTab === 'logs') loadLogRows();
  if (currentTab === 'protection') loadProtectionRows();
  if (currentTab === 'admin') loadPeopleRows();
}

function renderAddTab() {
  return `<section class="page-heading"><span class="eyebrow">Nouvel emprunt</span><h1>Ajout Matériel</h1><p class="muted">Photographiez ou importez le matériel à signaler.</p></section><section class="add-material-panel"><button type="button" class="camera-launch" data-action="photo"><span class="camera-symbol">＋</span><strong>${photoFile ? 'Changer la photo' : 'Ajouter une photo du matériel'}</strong><span>Prendre une photo ou choisir une image</span></button>${photoFile ? `<div class="selected-photo"><img src="${photoUrl}" alt="Aperçu du matériel"><button type="button" class="text-button danger-text" data-action="remove-photo">Retirer la photo</button></div>` : ''}<form id="take-form" class="add-form"><div class="optional-fields"><label class="field"><span>Nom de l’équipement <em>facultatif</em></span><input name="name" maxlength="100" placeholder="Ex. Multimètre"></label><label class="field"><span>Salle <em>facultatif</em></span><select name="room"><option value="">Sélectionner une salle</option>${rooms.map(room => `<option value="${esc(room.name)}">${esc(room.name)}</option>`).join('')}</select></label></div><button class="button button-primary add-submit" type="submit" ${photoFile ? '' : 'disabled'}>Ajouter le matériel</button></form></section>`;
}
function renderItemsTab() {
  const roomNames = [...new Set(items.map(item => item.room))];
  return `<section class="page-heading"><span class="eyebrow">État des emprunts</span><h1>Matériel Pris</h1><p class="muted">Liste des équipements actuellement sortis.</p></section><div class="section-heading"><span>${items.length} équipement(s) pris</span><label class="filter-label">Salle<select id="room-filter"><option value="">Toutes les salles</option>${roomNames.map(room => `<option>${esc(room)}</option>`).join('')}</select></label></div><div id="items-list" class="item-grid"></div>`;
}
function renderLogsTab() {
  return `<section class="page-heading"><span class="eyebrow">Traçabilité</span><h1>Journal</h1><p class="muted">Une ligne par emprunt, complétée lors du rangement.</p></section>${isStaff() ? `<div class="log-toolbar"><input id="log-search" class="search-input" placeholder="Rechercher nom, matériel, salle…"><button type="button" class="button button-secondary" data-action="open-reports">Signalements${reports.length ? ` <span class="button-count">${reports.length}</span>` : ''}</button></div>` : ''}<div id="logs-list" class="table-wrap"></div>`;
}
function renderProtectionTab() {
  return `<section class="page-heading"><span class="eyebrow">Configuration du service</span><h1>Protection</h1><p class="muted">Contrôlez les accès et les salles disponibles.</p></section><div class="management-grid"><section class="manage-card"><h2>Règles d’accès</h2><label class="toggle-row"><span>Bloquer l’accès des invités</span><input type="checkbox" data-setting="guests_blocked" ${settings.guests_blocked ? 'checked' : ''}></label><label class="toggle-row"><span>Vérification professeur obligatoire</span><input type="checkbox" data-setting="approval_required" ${settings.approval_required ? 'checked' : ''}></label>${isAdmin() ? `<label class="toggle-row"><span>Mode maintenance</span><input type="checkbox" data-setting="maintenance" ${settings.maintenance ? 'checked' : ''}></label>` : ''}</section><section class="manage-card"><h2>Salles</h2><div id="room-list" class="room-chips"></div><form id="room-form" class="inline-form"><input name="room" maxlength="30" required placeholder="Ajouter une salle"><button class="button button-secondary" type="submit">Ajouter</button></form></section><section class="manage-card wide-card"><h2>Comptes en attente</h2><div id="pending-list"></div></section></div>`;
}
function renderAdminTab() {
  return `<section class="page-heading"><span class="eyebrow">Administration</span><h1>Administrateur</h1><p class="muted">Gestion des comptes et des autorisations.</p></section><div class="management-grid"><section class="manage-card wide-card"><h2>Comptes utilisateur</h2><select id="account-role-filter" class="search-input account-role-filter" aria-label="Filtrer les comptes"><option value="all">Tous les comptes</option><option value="admin">Administrateurs</option><option value="professor">Professeurs</option><option value="student">Étudiants</option><option value="pending_student">Étudiants en attente</option><option value="blocked">Comptes bloqués</option></select><div id="people-list"></div></section><section class="manage-card"><h2>Adresses autorisées</h2><form id="allow-form" class="inline-form"><input name="email" type="email" required maxlength="100" placeholder="Adresse e-mail"><button class="button button-secondary" type="submit">Autoriser</button></form></section><section class="manage-card admin-danger-card"><h2>Maintenance des données</h2><button type="button" class="button button-danger" data-action="confirm-delete-logs">Supprimer tous les journaux</button><button type="button" class="button button-danger-outline" data-action="confirm-cleanup-users">Supprimer les invités et comptes en attente</button></section></div>`;
}

async function signedPhoto(path) {
  if (!path) return '';
  const { data, error } = await db.storage.from('equipment-photos').createSignedUrl(path, 3600);
  return error ? '' : data.signedUrl;
}
async function loadItemCards() {
  const container = document.querySelector('#items-list');
  if (!container) return;
  const filter = document.querySelector('#room-filter')?.value || '';
  const rows = items.filter(item => !filter || item.room === filter);
  if (!rows.length) { container.innerHTML = '<div class="empty-state">Aucun matériel actuellement pris.</div>'; return; }
  const cards = await Promise.all(rows.map(async item => {
    const photo = await signedPhoto(item.photo_path);
    const log = logs.find(row => row.item_id === item.id);
    return `<article class="item-card">${photo ? `<img class="item-photo" src="${photo}" alt="Photo du matériel">` : '<div class="item-photo placeholder-photo">—</div>'}<div class="item-info"><div class="item-title"><h3>${esc(item.name)}</h3><span class="room-pill">${esc(item.room)}</span></div><p>Pris par <strong>${esc(log?.borrower?.display_name || 'Utilisateur')}</strong></p><p class="tiny muted">${dateText(item.taken_at)}</p><button type="button" class="button button-return" data-action="return" data-id="${item.id}">Indiquer comme rangé</button>${isStaff() ? `<button type="button" class="text-button report-link" data-action="report-item" data-id="${item.id}">Signaler cet emprunt</button>` : ''}</div></article>`;
  }));
  container.innerHTML = cards.join('');
}

async function loadLogRows() {
  const container = document.querySelector('#logs-list');
  if (!container) return;
  const source = role() === 'student' ? logs.filter(log => today(log.created_at)) : logs;
  const query = document.querySelector('#log-search')?.value.toLowerCase() || '';
  const rows = source.filter(log => `${log.action} ${log.item_name} ${log.room} ${log.borrower?.display_name || ''} ${log.returner?.display_name || ''}`.toLowerCase().includes(query));
  if (!rows.length) { container.innerHTML = '<div class="empty-state">Aucune activité à afficher.</div>'; return; }
  const photos = await Promise.all(rows.map(log => signedPhoto(log.photo_path || log.item?.photo_path)));
  container.innerHTML = `<table class="loan-log-table"><thead><tr><th>État</th><th>Photo</th><th>Matériel</th><th>Salle</th><th>Nom emprunteur</th><th>Date d’emprunt</th><th>Nom rangeur</th><th>Date rangement</th>${isStaff() ? '<th>Actions</th>' : ''}</tr></thead><tbody>${rows.map((log, index) => `<tr class="${log.verified_at ? 'log-verified' : ''}"><td><span class="state-pill ${log.action === 'Rangé' ? 'state-returned' : 'state-borrowed'}">${log.action}</span>${log.verified_at ? `<small class="log-verification-meta">Vérifié par ${esc(log.verified_by_name || 'Personnel')} · ${dateText(log.verified_at)}</small>` : ''}</td><td>${photos[index] ? `<a href="${photos[index]}" target="_blank" rel="noopener noreferrer"><img class="log-photo" src="${photos[index]}" alt="Photo de ${esc(log.item_name)}"></a>` : '—'}</td><td>${esc(log.item_name)}</td><td>${esc(log.room)}</td><td>${esc(log.borrower?.display_name || 'Utilisateur')}</td><td>${dateText(log.created_at)}</td><td>${esc(log.returner?.display_name || '—')}</td><td>${dateText(log.returned_at)}</td>${isStaff() ? `<td class="log-extra-actions">${log.verified_at ? '' : `<button type="button" class="button button-verify button-small" data-action="verify-log" data-id="${log.id}">Vérifier</button>`}<button type="button" class="icon-button" data-action="report-log" data-id="${log.id}">Signaler</button></td>` : ''}</tr>`).join('')}</tbody></table>`;
}

function loadProtectionRows() {
  const roomList = document.querySelector('#room-list');
  if (roomList) roomList.innerHTML = rooms.map(room => `<span>${esc(room.name)}<button type="button" data-action="delete-room" data-id="${room.id}">×</button></span>`).join('');
  const pending = document.querySelector('#pending-list');
  if (pending) pending.innerHTML = people.filter(person => person.role === 'pending_student' || !person.approved).map(person => `<div class="person-row"><span><strong>${esc(person.display_name)}</strong> ${badge('pending_student')}</span><button type="button" class="button button-secondary button-small" data-action="approve" data-id="${person.id}">Vérifier</button></div>`).join('') || '<p class="muted">Aucun compte en attente.</p>';
}
function loadPeopleRows(filterValue = 'all') {
  const list = document.querySelector('#people-list');
  if (!list) return;
  const filter = document.querySelector('#account-role-filter');
  const rows = people.filter(person => person.role !== 'guest').filter(person => {
    if (filterValue === 'all') return true;
    if (filterValue === 'blocked') return person.blocked;
    return person.role === filterValue;
  });
  list.innerHTML = rows.map(person => `<div class="person-row"><span><strong>${esc(person.display_name)}</strong> ${badge(person.role)} ${person.blocked ? '<span class="badge badge-blocked">Bloqué</span>' : ''}</span><span class="person-actions">${person.role === 'pending_student' || !person.approved ? `<button type="button" class="button button-secondary button-small" data-action="approve" data-id="${person.id}">Vérifier</button>` : ''}<select data-person-role="${person.id}" aria-label="Rôle"><option value="pending_student" ${person.role === 'pending_student' ? 'selected' : ''}>Étudiant en attente</option><option value="student" ${person.role === 'student' ? 'selected' : ''}>Étudiant</option><option value="professor" ${person.role === 'professor' ? 'selected' : ''}>Professeur</option><option value="admin" ${person.role === 'admin' ? 'selected' : ''}>Administrateur</option></select><button type="button" class="text-button danger-text" data-action="block" data-id="${person.id}">${person.blocked ? 'Débloquer' : 'Bloquer'}</button>${isAdmin() ? `<button type="button" class="text-button danger-text" data-action="delete-user" data-id="${person.id}" data-name="${esc(person.display_name)}">Supprimer</button>` : ''}</span></div>`).join('') || '<p class="muted">Aucun compte trouvé.</p>';
  if (filter && !filter.dataset.bound) { filter.dataset.bound = '1'; filter.addEventListener('change', () => loadPeopleRows(filter.value)); }
}

function openModal(title, content) {
  document.querySelector('#dialog-root')?.remove();
  const root = document.createElement('div'); root.id = 'dialog-root'; root.className = 'modal-backdrop';
  root.innerHTML = `<section class="modal-card" role="dialog" aria-modal="true"><div class="modal-heading"><h2>${esc(title)}</h2><button type="button" class="icon-button" data-action="close-modal">Fermer</button></div><div class="modal-content">${content}</div></section>`;
  root.addEventListener('click', event => { if (event.target === root) root.remove(); });
  document.body.append(root);
}
function openReportForm(log) {
  openModal('Signaler un journal', `<dl class="report-context"><dt>État</dt><dd>${esc(log.action)}</dd><dt>Matériel</dt><dd>${esc(log.item_name)}</dd><dt>Salle</dt><dd>${esc(log.room)}</dd><dt>Emprunteur</dt><dd>${esc(log.borrower?.display_name || 'Utilisateur')}</dd><dt>Date d’emprunt</dt><dd>${dateText(log.created_at)}</dd></dl><form id="report-form" data-log-id="${log.id}" class="auth-form"><label for="report-reason">Raison du signalement</label><textarea id="report-reason" name="reason" maxlength="300" required></textarea><button type="submit" class="button button-primary full">Envoyer le signalement</button></form>`);
}

app.addEventListener('submit', async event => {
  const form = event.target;
  if (!(form instanceof HTMLFormElement)) return;
  event.preventDefault();
  if (busyElements.has(form)) return;
  busyElements.add(form);
  const submit = form.querySelector('[type="submit"]');
  if (submit) { submit.disabled = true; submit.dataset.label = submit.textContent; submit.textContent = 'Enregistrement…'; }
  const data = new FormData(form);
  try {
    if (form.id === 'guest-form') {
      const name = String(data.get('username') || '').trim();
      if (!name) throw new Error('Saisissez votre nom.');
      const { error } = await db.auth.signInAnonymously({ options: { data: { display_name: name.slice(0, 60) } } });
      if (error) throw error;
      await initialize();
    } else if (form.id === 'auth-form') {
      const email = String(data.get('email') || '').trim().toLowerCase();
      const password = String(data.get('password') || '');
      if (form.dataset.kind === 'register') {
        const { data: result, error } = await db.auth.signUp({ email, password, options: { data: { display_name: email, campus_id: email } } });
        if (error) throw error;
        if (result.session) await initialize(); else notify('Compte créé. La confirmation e-mail est activée dans Supabase.');
      } else {
        const { error } = await db.auth.signInWithPassword({ email, password });
        if (error) throw error;
        await initialize();
      }
    } else if (form.id === 'take-form') {
      let path = null;
      if (photoFile) {
        try {
          const ext = photoFile.type === 'image/png' ? 'png' : photoFile.type === 'image/webp' ? 'webp' : 'jpg';
          const pathName = `${user.id}/${crypto.randomUUID()}.${ext}`;
          const { error } = await db.storage.from('equipment-photos').upload(pathName, photoFile, { contentType: photoFile.type });
          if (error) throw error;
          path = pathName;
        } catch (error) { console.warn(error); notify('Photo non envoyée ; emprunt enregistré sans photo.'); }
      }
      const { error } = await db.rpc('take_item', { p_name: String(data.get('name') || '').trim() || '????', p_room: String(data.get('room') || '').trim() || '????', p_photo_path: path });
      if (error) throw error;
      photoFile = null; photoUrl = ''; currentTab = 'items'; await refresh(); notify('Matériel ajouté.');
    } else if (form.id === 'room-form') {
      const { error } = await db.from('rooms').insert({ name: String(data.get('room')).trim() });
      if (error) throw error;
      await refresh();
    } else if (form.id === 'allow-form') {
      const { error } = await db.rpc('add_allowed_identifier', { p_identifier: String(data.get('email')).trim().toLowerCase() });
      if (error) throw error;
      await refresh(); notify('Adresse autorisée.');
    }
  } catch (error) { showError(error); }
  finally {
    busyElements.delete(form);
    if (submit?.isConnected) { submit.disabled = false; submit.textContent = submit.dataset.label || submit.textContent; delete submit.dataset.label; }
  }
});

document.addEventListener('change', async event => {
  if (event.target.id === 'account-role-filter') { loadPeopleRows(event.target.value); return; }
  if (event.target.id === 'room-filter') { loadItemCards(); return; }
  if (event.target.dataset.setting) {
    const key = event.target.dataset.setting;
    try {
      if (key === 'maintenance' && !isAdmin()) throw new Error('La maintenance est réservée à l’administrateur.');
      const { error } = await db.rpc('update_site_setting', { p_key: key, p_value: event.target.checked });
      if (error) throw error;
      await refresh();
    } catch (error) { showError(error); await refresh(); }
  }
  if (event.target.dataset.personRole) {
    try {
      const { error } = await db.rpc('set_profile_role', { p_user_id: event.target.dataset.personRole, p_role: event.target.value });
      if (error) throw error;
      await refresh();
    } catch (error) { showError(error); await refresh(); }
  }
});

document.addEventListener('keydown', event => { if (event.key === 'Escape') document.querySelector('#dialog-root')?.remove(); });

document.addEventListener('click', async event => {
  const button = event.target.closest('[data-action]');
  if (!button) return;
  const action = button.dataset.action;
  if (busyElements.has(button)) return;
  busyElements.add(button);
  button.disabled = true;

  try {
    if (action === 'auth-mode') { authMode = button.dataset.mode; renderAuth(); }
    else if (action === 'tab') { currentTab = button.dataset.tab; render(); }
    else if (action === 'logout') {
      await db.auth.signOut({ scope: 'local' });
      user = null; profile = null; currentTab = 'add'; render();
    } else if (action === 'photo') { cameraInput.click(); }
    else if (action === 'remove-photo') { photoFile = null; photoUrl = ''; renderTab(); }
    else if (action === 'close-modal') { document.querySelector('#dialog-root')?.remove(); }
    else if (action === 'return') {
      const { error } = await db.rpc('return_item', { p_item_id: button.dataset.id });
      if (error) throw error;
      await refresh(); notify('Retour enregistré.');
    } else if (action === 'approve') {
      const { error } = await db.rpc('approve_profile', { p_user_id: button.dataset.id });
      if (error) throw error;
      await refresh(); notify('Compte vérifié.');
    } else if (action === 'verify-log') {
      const { error } = await db.rpc('verify_equipment_log', { p_log_id: button.dataset.id });
      if (error) throw error;
      await refresh();
      currentTab = 'logs';
      render();
      notify('Journal vérifié.');
    } else if (action === 'block') {
      const person = people.find(row => row.id === button.dataset.id);
      const { error } = await db.rpc('set_profile_blocked', { p_user_id: button.dataset.id, p_blocked: !person?.blocked });
      if (error) throw error;
      await refresh();
    } else if (action === 'delete-user') {
      if (!isAdmin()) throw new Error('Administrateur requis.');
      if (!window.confirm(`Supprimer définitivement le compte « ${button.dataset.name || ''} » ?`)) return;
      const { error } = await db.rpc('admin_delete_profile', { p_user_id: button.dataset.id });
      if (error) throw error;
      await refresh(); notify('Compte supprimé.');
    } else if (action === 'delete-log') {
      const { error } = await db.rpc('delete_equipment_log', { p_log_id: button.dataset.id });
      if (error) throw error;
      await refresh(); notify('Journal supprimé.');
    } else if (action === 'delete-room') {
      const { error } = await db.from('rooms').delete().eq('id', button.dataset.id);
      if (error) throw error;
      await refresh();
    } else if (action === 'report-log') {
      const log = logs.find(row => row.id === button.dataset.id);
      if (log) openReportForm(log);
    } else if (action === 'report-item') {
      const item = items.find(row => row.id === button.dataset.id);
      const log = logs.find(row => row.item_id === item?.id);
      if (log) openReportForm(log);
    } else if (action === 'confirm-delete-logs') {
      if (window.confirm('Supprimer définitivement tous les journaux ?')) {
        const { error } = await db.rpc('admin_delete_all_logs');
        if (error) throw error;
        await refresh(); notify('Journaux supprimés.');
      }
    } else if (action === 'confirm-cleanup-users') {
      if (window.confirm('Supprimer les comptes invités et les étudiants en attente ?')) {
        const { data, error } = await db.rpc('admin_cleanup_temporary_users');
        if (error) throw error;
        await refresh(); notify(`${data || 0} compte(s) temporaire(s) supprimé(s).`);
      }
    }
  } catch (error) { showError(error); }
  finally { busyElements.delete(button); if (button.isConnected) button.disabled = false; }
});

cameraInput.addEventListener('change', () => {
  const file = cameraInput.files?.[0];
  if (!file) return;
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 2097152) {
    notify('Choisissez une image JPEG, PNG ou WebP de 2 Mo maximum.'); cameraInput.value = ''; return;
  }
  photoFile = file;
  photoUrl = URL.createObjectURL(file);
  renderTab();
});

async function initialize() {
  await loadData();
  if (profile?.blocked) {
    await db.auth.signOut({ scope: 'local' });
    user = null; profile = null; notify('Compte bloqué.');
  }
  render();
}
async function refresh() { await loadData(); render(); }

async function start() {
  if (!SUPABASE_URL.startsWith('https://') || SUPABASE_ANON_KEY.length < 20) {
    app.innerHTML = '<section class="status-shell"><div class="status-card"><h1>Configuration requise</h1><p>Vérifiez supabase-config.js.</p></div></section>'; return;
  }
  await initialize();
  db.auth.onAuthStateChange((event) => {
    if (event === 'SIGNED_OUT') { user = null; profile = null; authMode = 'guest'; render(); }
  });
}
start().catch(showError);
