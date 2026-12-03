import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './supabase-config.js';

const app = document.querySelector('#app');
const sessionArea = document.querySelector('#session-area');
const toast = document.querySelector('#toast');
const cameraInput = document.querySelector('#camera-input');
const roles = { admin: 'Administrateur', professor: 'Professeur', student: 'Étudiant', guest: 'Invité' };
let db, user = null, profile = null, settings = {}, photoFile = null;
let items = [], logs = [], rooms = [], people = [], reports = [], toastTimer, authMode = 'guest';
const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[char]));
const role = () => profile?.role || 'guest';
const isStaff = () => ['admin', 'professor'].includes(role());
const isAdmin = () => role() === 'admin';
const isActive = () => Boolean(profile && profile.approved && !profile.blocked);
const formatDate = value => new Intl.DateTimeFormat('fr-FR', { dateStyle:'short', timeStyle:'short' }).format(new Date(value));
const isToday = value => new Date(value).toDateString() === new Date().toDateString();
function notify(message) { toast.textContent = message; toast.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => toast.classList.remove('show'), 3500); }
function showError(error) { console.error(error); notify(error?.message || 'Une erreur est survenue.'); }
function badge(value) { return `<span class="badge badge-${esc(value)}">${esc(roles[value] || value)}</span>`; }

async function loadData() {
  const profileResult = await db.from('profiles').select('*').eq('id', user.id).single();
  if (profileResult.error) throw profileResult.error;
  profile = profileResult.data;
  const [settingsResult, roomsResult, itemsResult, logsResult] = await Promise.all([
    db.from('site_settings').select('*').eq('id', 1).single(),
    db.from('rooms').select('*').order('name'),
    db.from('items').select('*').eq('status', 'out').order('taken_at', { ascending:false }),
    db.from('logs').select('*, profiles(display_name)').order('created_at', { ascending:false }).limit(isStaff() ? 500 : 100)
  ]);
  for (const result of [settingsResult, roomsResult, itemsResult, logsResult]) if (result.error) throw result.error;
  settings = settingsResult.data;
  rooms = roomsResult.data;
  items = itemsResult.data;
  logs = logsResult.data;
  if (isStaff()) {
    const [peopleResult, reportsResult] = await Promise.all([
      db.from('profiles').select('*').order('created_at', { ascending:false }),
      db.from('reports').select('*, profiles(display_name)').order('created_at', { ascending:false })
    ]);
    if (peopleResult.error) throw peopleResult.error;
    if (reportsResult.error) throw reportsResult.error;
    people = peopleResult.data;
    reports = reportsResult.data;
  } else {
    people = [];
    reports = [];
  }
}
async function refresh() { if (user) { await loadData(); render(); } }

function renderAuth() {
  const modes = [
    ['guest', 'Invité'],
    ['register', 'Créer un compte'],
    ['login', 'Se connecter']
  ];
  const isGuest = authMode === 'guest';
  const isRegister = authMode === 'register';
  app.innerHTML = `<section class="auth-shell">
    <div class="auth-intro"><span class="eyebrow">Gestion du matériel · IUT</span><h1>Un suivi simple et fiable du matériel.</h1><p>Déclarez les emprunts, consultez les objets sortis et enregistrez leur retour depuis un espace unique.</p><div class="auth-points"><span>Emprunts horodatés</span><span>Suivi par salle</span><span>Historique partagé</span></div></div>
    <div class="auth-card"><div class="auth-card-heading"><span class="eyebrow">Espace matériel</span><h2>Bienvenue</h2><p class="muted">Choisissez votre mode d’accès.</p></div>
      <div class="auth-tabs" role="tablist" aria-label="Mode d’accès">${modes.map(([value, label]) => `<button type="button" class="auth-tab ${authMode === value ? 'active' : ''}" data-action="auth-mode" data-mode="${value}" role="tab" aria-selected="${authMode === value}">${label}</button>`).join('')}</div>
      ${isGuest ? `<form id="guest-form" class="auth-form"><p class="form-hint">Continuez sans créer de compte. Choisissez le nom qui apparaîtra sur vos emprunts.</p><label for="guest-name">Nom à afficher</label><input id="guest-name" name="name" maxlength="60" required autocomplete="name" placeholder="Ex. Alex"><button class="button button-primary full" type="submit">Continuer en invité</button></form>` : `<form id="auth-form" data-kind="${authMode}" class="auth-form">${isRegister ? '<p class="form-hint">L’adresse e-mail sera également le nom affiché. Aucune validation par e-mail ne sera demandée si la confirmation est désactivée dans Supabase.</p>' : '<p class="form-hint">Connectez-vous avec l’adresse e-mail et le mot de passe de votre compte.</p>'}<label for="email">Adresse e-mail</label><input id="email" name="email" type="email" maxlength="100" required autocomplete="email" placeholder="vous@exemple.fr"><label for="password">Mot de passe</label><input id="password" name="password" type="password" minlength="8" required autocomplete="${isRegister ? 'new-password' : 'current-password'}" placeholder="8 caractères minimum"><button class="button button-primary full" type="submit">${isRegister ? 'Créer mon compte étudiant' : 'Se connecter'}</button></form>`}
      <p class="auth-footnote">Les données de l’application sont hébergées par Supabase.</p>
    </div>
  </section>`;
}
function renderStatus(title, message, button = 'Quitter') {
  app.innerHTML = `<section class="status-shell"><div class="status-card"><div class="status-mark"></div><span class="eyebrow">Espace matériel</span><h1>${esc(title)}</h1><p>${esc(message)}</p><button class="button button-secondary" data-action="logout">${esc(button)}</button></div></section>`;
}
function render() {
  sessionArea.innerHTML = user ? `<span class="user-chip">${esc(profile?.display_name || user.email || 'Invité')} ${badge(role())}</span><button class="button button-quiet button-small" data-action="logout">Quitter</button>` : '';
  if (!user) { renderAuth(); return; }
  if (settings.maintenance && !isAdmin()) { renderStatus('Maintenance en cours', 'Le site est temporairement indisponible.'); return; }
  if (profile?.blocked) { renderStatus('Accès désactivé', 'Ce compte est bloqué. Veuillez contacter un administrateur.'); return; }
  if (!isActive()) { renderStatus('Compte en attente', 'Un professeur doit approuver votre compte avant l’accès au site.'); return; }
  renderDashboard();
}

function renderDashboard() {
  const visibleLogs = role() === 'student' ? logs.filter(entry => isToday(entry.created_at)) : logs;
  const itemRooms = [...new Set(items.map(item => item.room))];
  app.innerHTML = `<section class="dashboard-head"><div><span class="eyebrow">Tableau de bord · ${esc(roles[role()])}</span><h1>Bonjour, ${esc(profile.display_name)}</h1><p class="muted">Déclarez un emprunt ou enregistrez le retour d’un objet.</p></div><div class="head-count"><strong>${items.length}</strong><span>objet(s) sorti(s)</span></div></section>
    ${settings.guests_blocked && role() === 'guest' ? '<div class="notice notice-warning">Les invités ne peuvent pas emprunter de matériel actuellement.</div>' : ''}
    <section class="card borrow-card"><div class="borrow-icon" aria-hidden="true">＋</div><div class="borrow-content"><h2>Déclarer un emprunt</h2><p class="muted">La photo et la salle sont facultatives. Les champs laissés vides seront indiqués par ???? .</p><form id="take-form" class="take-form"><label class="field"><span>Nom du matériel <em>facultatif</em></span><input name="name" maxlength="100" placeholder="Ex. Multimètre"></label><label class="field"><span>Salle <em>facultatif</em></span><select name="room"><option value="">Choisir une salle</option>${rooms.map(room => `<option value="${esc(room.name)}">${esc(room.name)}</option>`).join('')}</select></label><button type="button" class="button button-secondary photo-button" data-action="photo">${photoFile ? 'Photo sélectionnée' : 'Ajouter une photo'}</button><button class="button button-primary take-submit" type="submit">Signaler le matériel pris</button><div id="photo-preview" class="photo-preview">${photoFile ? `<img src="${URL.createObjectURL(photoFile)}" alt="Aperçu de la photo">` : ''}</div></form></div></section>
    <section class="section-block"><div class="section-heading"><div><span class="eyebrow">En cours</span><h2>Matériel actuellement pris</h2></div><label class="filter-label">Filtrer par salle<select id="room-filter"><option value="">Toutes les salles</option>${itemRooms.map(room => `<option>${esc(room)}</option>`).join('')}</select></label></div><div id="items-list" class="item-grid"></div></section>
    <section class="section-block"><div class="section-heading"><div><span class="eyebrow">Historique</span><h2>${role() === 'student' ? 'Activité du jour' : 'Journaux d’activité'}</h2></div>${isStaff() ? '<input id="log-search" class="search-input" placeholder="Rechercher nom, objet, salle…" aria-label="Rechercher dans les journaux">' : ''}</div><div id="logs-list" class="table-wrap"></div></section>
    ${isStaff() ? renderManagement() : ''}`;
  renderItems();
  renderLogs(visibleLogs);
}
async function signedPhoto(path) {
  if (!path) return '';
  const { data, error } = await db.storage.from('equipment-photos').createSignedUrl(path, 3600);
  return error ? '' : data.signedUrl;
}
async function renderItems() {
  const container = document.querySelector('#items-list');
  if (!container) return;
  const filter = document.querySelector('#room-filter')?.value || '';
  const rows = items.filter(item => !filter || item.room === filter);
  if (!rows.length) { container.innerHTML = '<div class="empty-state">Aucun objet sorti pour ce filtre.</div>'; return; }
  container.innerHTML = '<div class="empty-state">Chargement…</div>';
  container.innerHTML = (await Promise.all(rows.map(async item => {
    const photo = await signedPhoto(item.photo_path);
    return `<article class="item-card">${photo ? `<img class="item-photo" src="${photo}" alt="Photo du matériel">` : '<div class="item-photo placeholder-photo" aria-hidden="true">M</div>'}<div class="item-info"><div class="item-title"><h3>${esc(item.name)}</h3><span class="room-pill">${esc(item.room)}</span></div><p>Emprunté par <strong>${esc(item.taken_by === user.id ? profile.display_name : 'Utilisateur')}</strong></p><p class="tiny muted">${formatDate(item.taken_at)}</p><button class="button button-return" data-action="return" data-id="${item.id}">Indiquer comme rangé</button></div></article>`;
  }))).join('');
}
function renderLogs(source = logs) {
  const container = document.querySelector('#logs-list');
  if (!container) return;
  const query = document.querySelector('#log-search')?.value.toLowerCase() || '';
  const rows = source.filter(entry => `${entry.action} ${entry.item_name} ${entry.room} ${entry.profiles?.display_name || ''}`.toLowerCase().includes(query));
  container.innerHTML = rows.length ? `<table><thead><tr><th>Action</th><th>Matériel</th><th>Salle</th><th>Personne</th><th>Date et heure</th>${isStaff() ? '<th>Signaler</th>' : ''}</tr></thead><tbody>${rows.map(entry => `<tr><td><span class="action-dot ${entry.action === 'Pris' ? 'dot-out' : 'dot-in'}"></span>${esc(entry.action)}</td><td>${esc(entry.item_name)}</td><td>${esc(entry.room)}</td><td>${esc(entry.profiles?.display_name || 'Utilisateur')}</td><td>${formatDate(entry.created_at)}</td>${isStaff() ? `<td><button class="icon-button" data-action="report-log" data-id="${entry.id}" aria-label="Épingler un signalement">Épingler</button></td>` : ''}</tr>`).join('')}</tbody></table>` : '<div class="empty-state">Aucune activité à afficher.</div>';
}
function renderManagement() {
  return `<details class="management-panel"><summary>Outils de gestion · ${esc(roles[role()])}</summary><div class="management-grid">
    <section class="manage-card"><h3>Salles</h3><div class="room-chips">${rooms.map(room => `<span>${esc(room.name)}${isAdmin() ? `<button data-action="delete-room" data-id="${room.id}" aria-label="Supprimer la salle">×</button>` : ''}</span>`).join('')}</div><form id="room-form" class="inline-form"><input name="room" maxlength="30" required placeholder="Nouvelle salle"><button class="button button-secondary" type="submit">Ajouter</button></form></section>
    <section class="manage-card"><h3>Accès et protections</h3>${[['guests_blocked','Bloquer les invités'],['approval_required','Approbation professeur obligatoire'],['maintenance','Mode maintenance (sauf administrateur)']].map(([key,label]) => `<label class="toggle-row"><span>${label}</span><input type="checkbox" data-setting="${key}" ${settings[key] ? 'checked' : ''} ${isAdmin() ? '' : 'disabled'}></label>`).join('')}${isAdmin() ? '<form id="allow-form" class="inline-form"><input name="email" type="email" required maxlength="100" placeholder="Adresse e-mail autorisée"><button class="button button-secondary" type="submit">Autoriser</button></form>' : ''}<p class="tiny muted">Une liste vide laisse les inscriptions ouvertes.</p></section>
    <section class="manage-card wide-card"><h3>Comptes</h3>${people.map(person => `<div class="person-row"><span><strong>${esc(person.display_name)}</strong> ${badge(person.role)} ${person.approved ? '' : '<span class="badge badge-pending">À valider</span>'} ${person.blocked ? '<span class="badge badge-blocked">Bloqué</span>' : ''}</span><span class="person-actions">${!person.approved ? `<button class="text-button" data-action="approve" data-id="${person.id}">Approuver</button>` : ''}${isAdmin() ? `<select data-person-role="${person.id}" aria-label="Rôle de ${esc(person.display_name)}">${['student','professor','admin'].map(value => `<option value="${value}" ${person.role === value ? 'selected' : ''}>${roles[value]}</option>`).join('')}</select><button class="text-button danger-text" data-action="block" data-id="${person.id}">${person.blocked ? 'Débloquer' : 'Bloquer'}</button>` : ''}</span></div>`).join('') || '<p class="muted">Aucun compte.</p>'}</section>
    <section class="manage-card wide-card"><h3>Signalements épinglés</h3>${reports.map(report => `<div class="report-card"><span class="report-flag" aria-hidden="true">!</span><div><strong>${esc(report.title)}</strong><p class="tiny muted">${esc(report.details)} · ${formatDate(report.created_at)}</p></div>${isAdmin() ? `<button class="icon-button" data-action="delete-report" data-id="${report.id}" aria-label="Supprimer le signalement">Supprimer</button>` : ''}</div>`).join('') || '<p class="muted">Aucun signalement.</p>'}<form id="report-form" class="inline-form"><input name="title" maxlength="100" required placeholder="Titre"><input name="details" maxlength="300" placeholder="Détails"><button class="button button-secondary" type="submit">Épingler</button></form></section>
  </div></details>`;
}
async function uploadPhoto() {
  if (!photoFile) return null;
  const extension = photoFile.type === 'image/png' ? 'png' : photoFile.type === 'image/webp' ? 'webp' : 'jpg';
  const path = `${user.id}/${crypto.randomUUID()}.${extension}`;
  const { error } = await db.storage.from('equipment-photos').upload(path, photoFile, { contentType:photoFile.type, upsert:false });
  if (error) throw error;
  return path;
}

app.addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.target;
  const data = new FormData(form);
  try {
    if (form.id === 'guest-form') {
      const name = String(data.get('name') || '').trim().slice(0, 60);
      if (!name) return;
      const { error } = await db.auth.signInAnonymously({ options:{ data:{ display_name:name } } });
      if (error) throw error;
      await initializeSession();
    }
    if (form.id === 'auth-form') {
      const email = String(data.get('email') || '').trim().toLowerCase();
      const password = String(data.get('password') || '');
      if (form.dataset.kind === 'register') {
        const { data: result, error } = await db.auth.signUp({ email, password, options:{ data:{ display_name:email, campus_id:email } } });
        if (error) throw error;
        if (result.session) await initializeSession();
        else notify('Compte créé, mais Supabase exige une confirmation par e-mail. Désactivez-la dans les paramètres Auth de Supabase, puis réessayez.');
      } else {
        const { error } = await db.auth.signInWithPassword({ email, password });
        if (error) throw error;
        await initializeSession();
      }
    }
    if (form.id === 'take-form') {
      if (settings.guests_blocked && role() === 'guest') throw new Error('Les invités sont bloqués.');
      let photoPath = null;
      if (photoFile) {
        try { photoPath = await uploadPhoto(); }
        catch (error) { console.warn(error); notify('La photo n’a pas été envoyée ; l’emprunt sera enregistré sans photo.'); }
      }
      const { error } = await db.rpc('take_item', { p_name:String(data.get('name') || '').trim() || '????', p_room:String(data.get('room') || '').trim() || '????', p_photo_path:photoPath });
      if (error) throw error;
      photoFile = null;
      await refresh();
      notify('Emprunt enregistré.');
    }
    if (form.id === 'room-form') {
      const { error } = await db.from('rooms').insert({ name:String(data.get('room')).trim() });
      if (error) throw error;
      await refresh();
    }
    if (form.id === 'allow-form') {
      const { error } = await db.rpc('add_allowed_identifier', { p_identifier:String(data.get('email')).trim().toLowerCase() });
      if (error) throw error;
      await refresh();
      notify('Adresse e-mail autorisée.');
    }
    if (form.id === 'report-form') {
      const { error } = await db.from('reports').insert({ title:String(data.get('title')).trim(), details:String(data.get('details') || '').trim(), created_by:user.id });
      if (error) throw error;
      await refresh();
    }
  } catch (error) { showError(error); }
});
app.addEventListener('input', event => {
  if (event.target.id === 'log-search') renderLogs(role() === 'student' ? logs.filter(entry => isToday(entry.created_at)) : logs);
});
app.addEventListener('change', async event => {
  try {
    if (event.target.id === 'room-filter') renderItems();
    if (event.target.dataset.setting) {
      const { error } = await db.rpc('update_site_setting', { p_key:event.target.dataset.setting, p_value:event.target.checked });
      if (error) throw error;
      await refresh();
    }
    if (event.target.dataset.personRole) {
      const { error } = await db.rpc('set_profile_role', { p_user_id:event.target.dataset.personRole, p_role:event.target.value });
      if (error) throw error;
      await refresh();
    }
  } catch (error) { showError(error); await refresh(); }
});

// Listen on document so actions in both the main view and the header (including Quitter) work.
document.addEventListener('click', async event => {
  const button = event.target.closest('[data-action]');
  if (!button) return;
  const action = button.dataset.action;
  try {
    if (action === 'auth-mode') { authMode = button.dataset.mode; renderAuth(); }
    if (action === 'logout') {
      button.disabled = true;
      const { error } = await db.auth.signOut({ scope:'local' });
      if (error) throw error;
      user = null; profile = null; settings = {}; items = []; logs = []; people = []; reports = []; photoFile = null; authMode = 'guest';
      render();
      notify('Vous êtes déconnecté.');
    }
    if (action === 'photo') cameraInput.click();
    if (action === 'return') {
      const { error } = await db.rpc('return_item', { p_item_id:button.dataset.id });
      if (error) throw error;
      await refresh();
      notify('Retour enregistré.');
    }
    if (action === 'approve') {
      const { error } = await db.rpc('approve_profile', { p_user_id:button.dataset.id });
      if (error) throw error;
      await refresh();
    }
    if (action === 'block') {
      const person = people.find(value => value.id === button.dataset.id);
      const { error } = await db.rpc('set_profile_blocked', { p_user_id:button.dataset.id, p_blocked:!person?.blocked });
      if (error) throw error;
      await refresh();
    }
    if (action === 'delete-room') {
      const { error } = await db.from('rooms').delete().eq('id', button.dataset.id);
      if (error) throw error;
      await refresh();
    }
    if (action === 'report-log') {
      const row = logs.find(value => value.id === button.dataset.id);
      if (!row) return;
      const { error } = await db.from('reports').insert({ title:`Journal : ${row.action} — ${row.item_name}`, details:`${row.room} · ${formatDate(row.created_at)}`, created_by:user.id });
      if (error) throw error;
      await refresh();
    }
    if (action === 'delete-report') {
      const { error } = await db.from('reports').delete().eq('id', button.dataset.id);
      if (error) throw error;
      await refresh();
    }
  } catch (error) { showError(error); }
});
cameraInput.addEventListener('change', () => {
  const file = cameraInput.files?.[0];
  if (!file) return;
  if (!['image/jpeg','image/png','image/webp'].includes(file.type) || file.size > 2 * 1024 * 1024) {
    notify('Choisissez une image JPEG, PNG ou WebP de 2 Mo maximum.'); cameraInput.value = ''; return;
  }
  photoFile = file;
  const preview = document.querySelector('#photo-preview');
  if (preview) preview.innerHTML = `<img src="${URL.createObjectURL(file)}" alt="Aperçu de la photo">`;
  const photoButton = document.querySelector('[data-action="photo"]');
  if (photoButton) photoButton.textContent = 'Photo sélectionnée';
});

async function initializeSession() {
  const { data:{ session }, error } = await db.auth.getSession();
  if (error) throw error;
  user = session?.user || null;
  if (!user) { profile = null; render(); return; }
  await loadData();
  if (profile.blocked) {
    await db.auth.signOut({ scope:'local' });
    user = null;
    profile = null;
    notify('Ce compte est bloqué.');
  }
  render();
}
async function start() {
  if (!SUPABASE_URL.startsWith('https://') || SUPABASE_URL.includes('VOTRE-PROJET') || SUPABASE_ANON_KEY.length < 20 || SUPABASE_ANON_KEY.includes('VOTRE_CLE')) {
    app.innerHTML = '<section class="status-shell"><div class="status-card"><h1>Configuration Supabase requise</h1><p>Renseignez l’URL du projet et la clé publishable dans supabase-config.js.</p></div></section>';
    return;
  }
  db = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth:{ persistSession:true, autoRefreshToken:true, detectSessionInUrl:true } });
  db.auth.onAuthStateChange((event, session) => {
    if (event === 'SIGNED_OUT') { user = null; profile = null; authMode = 'guest'; render(); }
    else if (event === 'SIGNED_IN' || event === 'INITIAL_SESSION' || event === 'TOKEN_REFRESHED') {
      user = session?.user || null;
      if (user) setTimeout(() => initializeSession().catch(showError), 0);
    }
  });
  await initializeSession();
}
start().catch(showError);
