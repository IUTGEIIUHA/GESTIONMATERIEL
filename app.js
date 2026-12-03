import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './supabase-config.js';

const app = document.querySelector('#app');
const sessionArea = document.querySelector('#session-area');
const toast = document.querySelector('#toast');
const cameraInput = document.querySelector('#camera-input');
const roles = { admin: 'Administrateur', professor: 'Professeur', student: 'Étudiant', guest: 'Invité' };
let db, user, profile, settings = {}, photoFile, items = [], logs = [], rooms = [], people = [], reports = [], toastTimer;
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const role = () => profile?.role || 'guest';
const isStaff = () => ['admin','professor'].includes(role());
const isAdmin = () => role() === 'admin';
const active = () => Boolean(profile && profile.approved && !profile.blocked);
const dateText = value => new Intl.DateTimeFormat('fr-FR',{dateStyle:'short',timeStyle:'short'}).format(new Date(value));
const today = value => new Date(value).toDateString() === new Date().toDateString();
function notify(text) { toast.textContent = text; toast.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => toast.classList.remove('show'), 3500); }
function showError(error) { console.error(error); notify(error?.message || 'Une erreur est survenue.'); }
function badge(value) { return `<span class="badge badge-${esc(value)}">${esc(roles[value] || value)}</span>`; }
async function loadData() {
  const [p,s,r,i,l] = await Promise.all([
    db.from('profiles').select('*').eq('id', user.id).single(),
    db.from('site_settings').select('*').eq('id', 1).single(),
    db.from('rooms').select('*').order('name'),
    db.from('items').select('*').eq('status','out').order('taken_at',{ascending:false}),
    db.from('logs').select('*, profiles(display_name)').order('created_at',{ascending:false}).limit(isStaff() ? 500 : 100)
  ]);
  for (const result of [p,s,r,i,l]) if (result.error) throw result.error;
  profile=p.data; settings=s.data; rooms=r.data; items=i.data; logs=l.data;
  if (isStaff()) {
    const [u,rp] = await Promise.all([
      db.from('profiles').select('*').order('created_at',{ascending:false}),
      db.from('reports').select('*, profiles(display_name)').order('created_at',{ascending:false})
    ]);
    if (u.error) throw u.error; if (rp.error) throw rp.error;
    people=u.data; reports=rp.data;
  } else { people=[]; reports=[]; }
}
async function refresh() { if (user) { await loadData(); render(); } }
function welcome() {
  app.innerHTML = `<section class="welcome-grid"><div class="welcome-copy"><span class="eyebrow">IUT · gestion du matériel</span><h1>Le matériel, au bon endroit.</h1><p>Signalez un emprunt en quelques secondes, retrouvez les objets sortis et indiquez leur retour.</p><div class="feature-list"><span>📸 Photo facultative</span><span>🕒 Horodatage automatique</span><span>📍 Tri par salle</span></div><div class="notice notice-info">Les comptes et les données sont gérés par Supabase.</div></div><div class="card entry-card"><h2>Bienvenue</h2><p class="muted">Choisissez comment accéder au site.</p><button class="button button-primary full" data-action="guest">Continuer en invité</button><button class="button button-secondary full" data-action="register">Créer un compte étudiant</button><button class="button button-quiet full" data-action="login">Se connecter</button></div></section>`;
}
function authForm(kind) {
  const signup = kind === 'register';
  app.innerHTML = `<section class="narrow"><button class="text-button" data-action="home">← Retour</button><div class="card form-card"><span class="eyebrow">${signup?'Nouveau compte':'Connexion'}</span><h1>${signup?'Créer un compte étudiant':'Se connecter'}</h1><p class="muted">${signup?'Votre adresse e-mail sert aussi de nom affiché et d’identifiant autorisé.':'Connectez-vous avec votre adresse e-mail et votre mot de passe.'}</p><form id="auth-form" data-kind="${kind}" class="stack"><label for="email">Adresse e-mail</label><input id="email" name="email" type="email" required maxlength="100" autocomplete="email" placeholder="vous@exemple.fr"><label for="password">Mot de passe</label><input id="password" name="password" type="password" minlength="8" required autocomplete="${signup?'new-password':'current-password'}" placeholder="8 caractères minimum"><button class="button button-primary" type="submit">${signup?'Créer mon compte':'Se connecter'}</button></form></div></section>`;
}
function render() {
  sessionArea.innerHTML = user ? `<span class="user-chip">${esc(profile?.display_name || user.email || 'Invité')} · ${badge(role())}</span><button class="button button-quiet button-small" data-action="logout">Quitter</button>` : '';
  if (!user) { welcome(); return; }
  if (settings.maintenance && !isAdmin()) { app.innerHTML='<section class="narrow"><div class="card centered"><div class="maintenance-icon">🔧</div><h1>Maintenance</h1><p class="muted">Le site est temporairement indisponible.</p><button class="button button-quiet" data-action="logout">Quitter</button></div></section>'; return; }
  if (profile?.blocked) { app.innerHTML='<section class="narrow"><div class="card centered"><h1>Compte bloqué</h1><p class="muted">Contactez un administrateur.</p><button class="button button-quiet" data-action="logout">Quitter</button></div></section>'; return; }
  if (!active()) { app.innerHTML='<section class="narrow"><div class="card centered"><div class="maintenance-icon">⏳</div><h1>Compte en attente</h1><p class="muted">Un professeur doit approuver votre compte.</p><button class="button button-quiet" data-action="logout">Quitter</button></div></section>'; return; }
  dashboard();
}
function dashboard() {
  const userLogs = role()==='student' ? logs.filter(x=>today(x.created_at)) : logs;
  const currentRooms = [...new Set(items.map(x=>x.room))];
  app.innerHTML = `<section class="dashboard-head"><div><span class="eyebrow">Tableau de bord · ${esc(roles[role()])}</span><h1>Bonjour, ${esc(profile.display_name)} 👋</h1><p class="muted">Déclarez un emprunt ou enregistrez le retour d’un objet.</p></div><div class="head-count"><strong>${items.length}</strong><span>objet(s) sorti(s)</span></div></section>
  ${settings.guests_blocked && role()==='guest' ? '<div class="notice notice-warning">Les invités ne peuvent pas emprunter de matériel actuellement.</div>' : ''}
  <section class="card borrow-card"><div class="borrow-icon">📷</div><div class="borrow-content"><h2>Vous prenez du matériel ?</h2><p class="muted">Photo et salle facultatives ; les champs vides seront notés ????.</p><form id="take-form" class="take-form"><label class="field"><span>Nom du matériel <em>facultatif</em></span><input name="name" maxlength="100" placeholder="Ex. Multimètre"></label><label class="field"><span>Salle <em>facultatif</em></span><select name="room"><option value="">Choisir une salle</option>${rooms.map(x=>`<option value="${esc(x.name)}">${esc(x.name)}</option>`).join('')}</select></label><button type="button" class="button button-secondary photo-button" data-action="photo">${photoFile?'✓ Photo prête':'📷 Ajouter une photo'}</button><button class="button button-primary take-submit" type="submit">Signaler le matériel pris</button><div id="photo-preview" class="photo-preview">${photoFile?`<img src="${URL.createObjectURL(photoFile)}" alt="Aperçu">`:''}</div></form></div></section>
  <section class="section-block"><div class="section-heading"><div><span class="eyebrow">En cours</span><h2>Matériel actuellement pris</h2></div><label class="filter-label">Filtrer par salle<select id="room-filter"><option value="">Toutes les salles</option>${currentRooms.map(x=>`<option>${esc(x)}</option>`).join('')}</select></label></div><div id="items-list" class="item-grid"></div></section>
  <section class="section-block"><div class="section-heading"><div><span class="eyebrow">Historique</span><h2>${role()==='student'?'Activité du jour':'Journaux d’activité'}</h2></div>${isStaff()?'<input id="log-search" class="search-input" placeholder="Rechercher nom, objet, salle…">':''}</div><div id="logs-list" class="table-wrap"></div></section>${isStaff()?management():''}`;
  showItems(); showLogs(userLogs);
}
async function signedPhoto(path) { if (!path) return ''; const {data,error}=await db.storage.from('equipment-photos').createSignedUrl(path,3600); if(error)return ''; return data.signedUrl; }
async function showItems() {
  const wrap=document.querySelector('#items-list'); if(!wrap)return;
  const filter=document.querySelector('#room-filter')?.value||''; const rows=items.filter(x=>!filter||x.room===filter);
  if(!rows.length){wrap.innerHTML='<div class="empty-state">Aucun objet sorti pour ce filtre. Tout est rangé ! ✨</div>';return;}
  wrap.innerHTML='<div class="empty-state">Chargement…</div>';
  wrap.innerHTML=(await Promise.all(rows.map(async x=>{const photo=await signedPhoto(x.photo_path);return `<article class="item-card">${photo?`<img class="item-photo" src="${photo}" alt="Photo du matériel">`:'<div class="item-photo placeholder-photo">📦</div>'}<div class="item-info"><div class="item-title"><h3>${esc(x.name)}</h3><span class="room-pill">${esc(x.room)}</span></div><p>Pris par <strong>${esc(x.taken_by===user.id?profile.display_name:'Utilisateur')}</strong></p><p class="tiny muted">${dateText(x.taken_at)}</p><button class="button button-return" data-action="return" data-id="${x.id}">✓ Indiquer comme rangé</button></div></article>`;}))).join('');
}
function showLogs(source=logs) {
  const wrap=document.querySelector('#logs-list');if(!wrap)return;
  const query=document.querySelector('#log-search')?.value.toLowerCase()||'';
  const rows=source.filter(x=>`${x.action} ${x.item_name} ${x.room} ${x.profiles?.display_name||''}`.toLowerCase().includes(query));
  wrap.innerHTML=rows.length?`<table><thead><tr><th>Action</th><th>Matériel</th><th>Salle</th><th>Personne</th><th>Date et heure</th>${isStaff()?'<th>Signaler</th>':''}</tr></thead><tbody>${rows.map(x=>`<tr><td><span class="action-dot ${x.action==='Pris'?'dot-out':'dot-in'}"></span>${esc(x.action)}</td><td>${esc(x.item_name)}</td><td>${esc(x.room)}</td><td>${esc(x.profiles?.display_name||'Utilisateur')}</td><td>${dateText(x.created_at)}</td>${isStaff()?`<td><button class="icon-button" data-action="report-log" data-id="${x.id}" aria-label="Épingler">⚑</button></td>`:''}</tr>`).join('')}</tbody></table>`:'<div class="empty-state">Aucune activité à afficher.</div>';
}
function management() {
 return `<details class="management-panel"><summary>Outils de gestion · ${esc(roles[role()])}</summary><div class="management-grid"><section class="manage-card"><h3>Salles</h3><div class="room-chips">${rooms.map(x=>`<span>${esc(x.name)}${isAdmin()?`<button data-action="delete-room" data-id="${x.id}" aria-label="Supprimer">×</button>`:''}</span>`).join('')}</div><form id="room-form" class="inline-form"><input name="room" maxlength="30" required placeholder="Nouvelle salle"><button class="button button-secondary">Ajouter</button></form></section>
 <section class="manage-card"><h3>Accès & protections</h3>${[['guests_blocked','Bloquer les invités'],['approval_required','Approbation professeur obligatoire'],['maintenance','Mode maintenance (sauf admin)']].map(([key,label])=>`<label class="toggle-row"><span>${label}</span><input type="checkbox" data-setting="${key}" ${settings[key]?'checked':''} ${isAdmin()?'':'disabled'}></label>`).join('')}${isAdmin()?'<form id="allow-form" class="inline-form"><input name="email" type="email" required maxlength="100" placeholder="Adresse e-mail autorisée"><button class="button button-secondary">Autoriser</button></form>':''}<p class="tiny muted">Les inscriptions sont autorisées si l’adresse e-mail est dans la liste. Une liste vide laisse l’inscription ouverte.</p></section>
 <section class="manage-card wide-card"><h3>Comptes</h3>${people.map(p=>`<div class="person-row"><span><strong>${esc(p.display_name)}</strong> ${badge(p.role)} ${p.approved?'':'<span class="badge badge-pending">À valider</span>'} ${p.blocked?'<span class="badge badge-blocked">Bloqué</span>':''}</span><span class="person-actions">${!p.approved?`<button class="text-button" data-action="approve" data-id="${p.id}">Approuver</button>`:''}${isAdmin()?`<select data-person-role="${p.id}" aria-label="Rôle de ${esc(p.display_name)}">${['student','professor','admin'].map(r=>`<option value="${r}" ${p.role===r?'selected':''}>${roles[r]}</option>`).join('')}</select><button class="text-button danger-text" data-action="block" data-id="${p.id}">${p.blocked?'Débloquer':'Bloquer'}</button>`:''}</span></div>`).join('')||'<p class="muted">Aucun compte.</p>'}</section>
 <section class="manage-card wide-card"><h3>Signalements épinglés</h3>${reports.map(r=>`<div class="report-card"><span class="report-flag">⚑</span><div><strong>${esc(r.title)}</strong><p class="tiny muted">${esc(r.details)} · ${dateText(r.created_at)}</p></div>${isAdmin()?`<button class="icon-button" data-action="delete-report" data-id="${r.id}">×</button>`:''}</div>`).join('')||'<p class="muted">Aucun signalement.</p>'}<form id="report-form" class="inline-form"><input name="title" maxlength="100" required placeholder="Titre"><input name="details" maxlength="300" placeholder="Détails"><button class="button button-secondary">Épingler</button></form></section></div></details>`;
}
async function uploadPhoto(){if(!photoFile)return null;const ext=photoFile.type==='image/png'?'png':photoFile.type==='image/webp'?'webp':'jpg';const path=`${user.id}/${crypto.randomUUID()}.${ext}`;const {error}=await db.storage.from('equipment-photos').upload(path,photoFile,{contentType:photoFile.type});if(error)throw error;return path;}
app.addEventListener('submit',async e=>{
 e.preventDefault();const f=e.target,d=new FormData(f);
 try{
  if(f.id==='auth-form'){
   const email=String(d.get('email')).trim().toLowerCase(),password=String(d.get('password'));
   if(f.dataset.kind==='register'){
    const {data,error}=await db.auth.signUp({email,password,options:{data:{display_name:email,campus_id:email}}});if(error)throw error;
    if(data.session)await initSession();else notify('Compte créé. Vérifiez votre e-mail, puis connectez-vous.');
   }else{const {error}=await db.auth.signInWithPassword({email,password});if(error)throw error;await initSession();}
  }
  if(f.id==='take-form'){
   if(settings.guests_blocked&&role()==='guest')throw new Error('Les invités sont bloqués.');
   let path=null;try{path=await uploadPhoto();}catch(err){console.warn(err);notify('Photo non envoyée ; enregistrement sans photo.');}
   const {error}=await db.rpc('take_item',{p_name:String(d.get('name')||'').trim()||'????',p_room:String(d.get('room')||'').trim()||'????',p_photo_path:path});if(error)throw error;photoFile=null;await refresh();notify('Emprunt enregistré.');
  }
  if(f.id==='room-form'){const {error}=await db.from('rooms').insert({name:String(d.get('room')).trim()});if(error)throw error;await refresh();}
  if(f.id==='allow-form'){const {error}=await db.rpc('add_allowed_identifier',{p_identifier:String(d.get('email')).trim().toLowerCase()});if(error)throw error;await refresh();notify('Adresse e-mail autorisée.');}
  if(f.id==='report-form'){const {error}=await db.from('reports').insert({title:String(d.get('title')).trim(),details:String(d.get('details')||'').trim(),created_by:user.id});if(error)throw error;await refresh();}
 }catch(err){showError(err);}
});
app.addEventListener('input',e=>{if(e.target.id==='log-search')showLogs(role()==='student'?logs.filter(x=>today(x.created_at)):logs);});
app.addEventListener('change',async e=>{try{
 if(e.target.id==='room-filter')showItems();
 if(e.target.dataset.setting){const {error}=await db.rpc('update_site_setting',{p_key:e.target.dataset.setting,p_value:e.target.checked});if(error)throw error;await refresh();}
 if(e.target.dataset.personRole){const {error}=await db.rpc('set_profile_role',{p_user_id:e.target.dataset.personRole,p_role:e.target.value});if(error)throw error;await refresh();}
}catch(err){showError(err);await refresh();}});
app.addEventListener('click',async e=>{const b=e.target.closest('[data-action]');if(!b)return;const a=b.dataset.action;try{
 if(a==='home')welcome();if(a==='register'||a==='login')authForm(a);
 if(a==='guest'){const name=prompt('Votre nom à afficher (max. 60 caractères)');if(!name?.trim())return;const {error}=await db.auth.signInAnonymously({options:{data:{display_name:name.trim().slice(0,60)}}});if(error)throw error;await initSession();}
 if(a==='logout'){await db.auth.signOut();user=null;profile=null;render();}
 if(a==='photo')cameraInput.click();
 if(a==='return'){const {error}=await db.rpc('return_item',{p_item_id:b.dataset.id});if(error)throw error;await refresh();notify('Retour enregistré.');}
 if(a==='approve'){const {error}=await db.rpc('approve_profile',{p_user_id:b.dataset.id});if(error)throw error;await refresh();}
 if(a==='block'){const p=people.find(x=>x.id===b.dataset.id);const {error}=await db.rpc('set_profile_blocked',{p_user_id:b.dataset.id,p_blocked:!p.blocked});if(error)throw error;await refresh();}
 if(a==='delete-room'){const {error}=await db.from('rooms').delete().eq('id',b.dataset.id);if(error)throw error;await refresh();}
 if(a==='report-log'){const x=logs.find(y=>y.id===b.dataset.id);const {error}=await db.from('reports').insert({title:`Journal : ${x.action} — ${x.item_name}`,details:`${x.room} · ${dateText(x.created_at)}`,created_by:user.id});if(error)throw error;await refresh();}
 if(a==='delete-report'){const {error}=await db.from('reports').delete().eq('id',b.dataset.id);if(error)throw error;await refresh();}
 }catch(err){showError(err);}});
cameraInput.addEventListener('change',()=>{const file=cameraInput.files?.[0];if(!file)return;if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>2*1024*1024){notify('Image JPEG, PNG ou WebP de 2 Mo maximum.');cameraInput.value='';return;}photoFile=file;const preview=document.querySelector('#photo-preview');if(preview)preview.innerHTML=`<img src="${URL.createObjectURL(file)}" alt="Aperçu">`;const button=document.querySelector('[data-action="photo"]');if(button)button.textContent='✓ Photo prête';});
async function initSession(){const {data:{session}}=await db.auth.getSession();user=session?.user||null;if(!user){profile=null;render();return;}try{await loadData();if(profile.blocked){await db.auth.signOut();user=null;notify('Ce compte est bloqué.');}render();}catch(err){showError(err);render();}}
async function start(){if(!SUPABASE_URL.startsWith('https://')||SUPABASE_URL.includes('VOTRE-PROJET')||SUPABASE_ANON_KEY.length<20||SUPABASE_ANON_KEY.includes('VOTRE_CLE')){app.innerHTML='<section class="narrow"><div class="card form-card"><h1>Configuration Supabase requise</h1><p>Renseignez l’URL du projet et la clé publishable dans <code>supabase-config.js</code>.</p></div></section>';return;}db=createClient(SUPABASE_URL,SUPABASE_ANON_KEY,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});db.auth.onAuthStateChange((_event,session)=>{user=session?.user||null;setTimeout(()=>initSession(),0);});await initSession();}
start().catch(showError);
