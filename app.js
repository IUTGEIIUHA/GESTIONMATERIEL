import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './supabase-config.js';

const app = document.querySelector('#app');
const sessionArea = document.querySelector('#session-area');
const toast = document.querySelector('#toast');
const cameraInput = document.querySelector('#camera-input');
const ROLES = { admin:'Administrateur', professor:'Professeur', student:'Étudiant', guest:'Invité' };
const TAB_LABELS = { add:'Ajout Matériel', items:'Matériel Pris', logs:'Log', protection:'Protection', admin:'Administrateur' };
let db, user = null, profile = null, settings = {}, photoFile = null, photoUrl = '';
let items = [], logs = [], rooms = [], people = [], reports = [], toastTimer, authMode = 'guest', currentTab = 'add';
let logRenderToken = 0;
const busyActions = new WeakSet();
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const role = () => profile?.role || 'guest';
const staff = () => ['admin','professor'].includes(role());
const isAdmin = () => role() === 'admin';
const active = () => Boolean(profile && profile.approved && !profile.blocked);
const dateText = value => new Intl.DateTimeFormat('fr-FR',{dateStyle:'short',timeStyle:'short'}).format(new Date(value));
const today = value => new Date(value).toDateString() === new Date().toDateString();
function notify(message) { toast.textContent = message; toast.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(()=>toast.classList.remove('show'),3500); }
function showError(error) { console.error(error); notify(error?.message || 'Une erreur est survenue.'); }
function badge(value) { return `<span class="badge badge-${esc(value)}">${esc(ROLES[value]||value)}</span>`; }
function availableTabs() {
  const list = [['add',TAB_LABELS.add],['items',TAB_LABELS.items]];
  if (role() !== 'guest') list.push(['logs',TAB_LABELS.logs]);
  if (staff()) list.push(['protection',TAB_LABELS.protection]);
  if (isAdmin()) list.push(['admin',TAB_LABELS.admin]);
  return list;
}

async function loadData() {
  const profileResult = await db.from('profiles').select('*').eq('id',user.id).single();
  if (profileResult.error) throw profileResult.error;
  profile = profileResult.data;
  const [settingsResult,roomsResult,itemsResult,logsResult] = await Promise.all([
    db.from('site_settings').select('*').eq('id',1).single(),
    db.from('rooms').select('*').order('name'),
    db.from('items').select('*').eq('status','out').order('taken_at',{ascending:false}),
    db.from('logs').select('*, profiles(display_name), item:items!logs_item_id_fkey(photo_path)').order('created_at',{ascending:false}).limit(staff()?500:100)
  ]);
  for (const result of [settingsResult,roomsResult,itemsResult,logsResult]) if (result.error) throw result.error;
  settings=settingsResult.data; rooms=roomsResult.data; items=itemsResult.data; logs=logsResult.data;
  if (staff()) {
    const [peopleResult,reportsResult]=await Promise.all([
      db.from('profiles').select('*').neq('role','guest').order('created_at',{ascending:false}),
      db.from('reports').select('*, profiles!reports_created_by_fkey(display_name)').order('created_at',{ascending:false})
    ]);
    if (peopleResult.error) throw peopleResult.error;
    if (reportsResult.error) throw reportsResult.error;
    people=peopleResult.data.filter(person=>person.role!=='guest');
    reports=reportsResult.data;
  } else { people=[]; reports=[]; }
}
async function refresh() { if (user) { await loadData(); render(); } }

function renderAuth() {
  const modes=[['guest','Invité'],['register','Créer un compte'],['login','Se connecter']];
  const guest=authMode==='guest', register=authMode==='register';
  app.innerHTML=`<section class="auth-page"><div class="auth-card">
    <div class="auth-heading"><span class="eyebrow">Gestion du matériel</span><h1>${guest?'Accès invité':register?'Créer un compte':'Connexion'}</h1><p>${guest?'Continuer sans compte':register?'Créez votre accès étudiant.':'Accédez à votre espace matériel.'}</p></div>
    <div class="auth-tabs" role="tablist" aria-label="Mode d’accès">${modes.map(([value,label])=>`<button type="button" class="auth-tab ${authMode===value?'active':''}" data-action="auth-mode" data-mode="${value}" role="tab" aria-selected="${authMode===value}">${label}</button>`).join('')}</div>
    ${guest?`<form id="guest-form" class="auth-form"><label for="guest-name">Votre nom :</label><input id="guest-name" name="username" type="text" maxlength="60" required autocomplete="username" autocapitalize="words" placeholder="Ex. Alex"><p class="form-hint">Votre nom sera associé à vos emprunts. Si votre navigateur propose un nom enregistré, vous pouvez le sélectionner.</p><button class="button button-primary full" type="submit">Continuer en invité</button></form>`:`<form id="auth-form" data-kind="${authMode}" class="auth-form"><label for="email">Adresse e-mail</label><input id="email" name="email" type="email" maxlength="100" required autocomplete="email" placeholder="vous@exemple.fr"><label for="password">Mot de passe</label><input id="password" name="password" type="password" minlength="8" required autocomplete="${register?'new-password':'current-password'}" placeholder="8 caractères minimum">${register?'<p class="form-hint">L’adresse e-mail servira aussi de nom affiché.</p>':''}<button class="button button-primary full" type="submit">${register?'Créer mon compte étudiant':'Se connecter'}</button></form>`}
    <p class="auth-footnote">Données hébergées par Supabase</p>
  </div></section>`;
}
function renderStatus(title,message) { app.innerHTML=`<section class="status-shell"><div class="status-card"><div class="status-mark" aria-hidden="true"></div><span class="eyebrow">Espace matériel</span><h1>${esc(title)}</h1><p>${esc(message)}</p><button type="button" class="button button-secondary" data-action="logout">Quitter</button></div></section>`; }
function render() {
  sessionArea.innerHTML=user?`<span class="user-chip">${esc(profile?.display_name||user.email||'Invité')} ${badge(role())}</span><button type="button" class="button button-quiet button-small" data-action="logout">Quitter</button>`:'';
  if(!user){renderAuth();return;}
  if(settings.maintenance&&!isAdmin()){renderStatus('Maintenance en cours','Le site est temporairement indisponible.');return;}
  if(profile?.blocked){renderStatus('Accès désactivé','Ce compte est bloqué. Veuillez contacter un administrateur.');return;}
  if(!active()){renderStatus('Compte en attente','Un professeur doit approuver votre compte avant l’accès au site.');return;}
  const tabs=availableTabs(); if(!tabs.some(([key])=>key===currentTab)) currentTab='add';
  app.innerHTML=`<nav class="main-tabs" aria-label="Navigation principale">${tabs.map(([key,label])=>`<button type="button" class="main-tab ${currentTab===key?'selected':''}" data-action="tab" data-tab="${key}" aria-current="${currentTab===key?'page':'false'}">${label}${key==='logs'&&staff()&&reports.length?`<span class="tab-count" aria-label="${reports.length} signalement(s)">${reports.length}</span>`:''}</button>`).join('')}</nav><div id="tab-content" class="tab-content"></div>`;
  renderTab();
}
function renderTab() {
  const panel=document.querySelector('#tab-content'); if(!panel)return;
  if(currentTab==='add') panel.innerHTML=renderAddTab();
  if(currentTab==='items') panel.innerHTML=renderItemsTab();
  if(currentTab==='logs') panel.innerHTML=renderLogsTab();
  if(currentTab==='protection') panel.innerHTML=renderProtectionTab();
  if(currentTab==='admin') panel.innerHTML=renderAdminTab();
  if(currentTab==='items') renderItemCards();
  if(currentTab==='logs') renderLogRows();
  if(currentTab==='protection') renderRoomList();
  if(currentTab==='admin') renderPeople();
}
function renderAddTab() {
 return `<section class="page-heading"><span class="eyebrow">Nouvel emprunt</span><h1>Ajout Matériel</h1><p class="muted">Photographiez ou importez le matériel à signaler.</p></section><section class="add-material-panel"><button type="button" class="camera-launch" data-action="photo"><span class="camera-symbol" aria-hidden="true">＋</span><strong>${photoFile?'Changer la photo':'Ajouter une photo du matériel'}</strong><span>Prendre une photo ou choisir une image sur votre appareil</span></button>${photoFile?`<div class="selected-photo"><img src="${photoUrl}" alt="Aperçu du matériel"><button type="button" class="text-button danger-text" data-action="remove-photo">Retirer la photo</button></div>`:''}<form id="take-form" class="add-form"><div class="optional-fields"><label class="field"><span>Nom de l’équipement <em>facultatif</em></span><input name="name" maxlength="100" placeholder="Ex. Multimètre"></label><label class="field"><span>Salle <em>facultatif</em></span><select name="room"><option value="">Sélectionner une salle</option>${rooms.map(room=>`<option value="${esc(room.name)}">${esc(room.name)}</option>`).join('')}</select></label></div><button class="button button-primary add-submit" type="submit" ${photoFile?'':'disabled'}>Ajouter le matériel</button></form></section>`;
}
function renderItemsTab(){const itemRooms=[...new Set(items.map(item=>item.room))];return `<section class="page-heading"><span class="eyebrow">État des emprunts</span><h1>Matériel Pris</h1><p class="muted">Liste des équipements actuellement sortis.</p></section><div class="section-heading"><span>${items.length} équipement(s) pris</span><label class="filter-label">Salle<select id="room-filter"><option value="">Toutes les salles</option>${itemRooms.map(room=>`<option>${esc(room)}</option>`).join('')}</select></label></div><div id="items-list" class="item-grid"></div>`;}
function renderLogsTab(){return `<section class="page-heading"><span class="eyebrow">Traçabilité</span><h1>Journal</h1><p class="muted">Historique des prises et des retours.</p></section>${staff()?`<div class="log-toolbar"><input id="log-search" class="search-input" placeholder="Rechercher nom, matériel, salle…" aria-label="Rechercher dans les journaux"><button type="button" class="button button-secondary" data-action="open-reports">Signalements${reports.length?`<span class="button-count">${reports.length}</span>`:''}</button></div>`:''}<div id="logs-list" class="table-wrap"></div>`;}
function renderProtectionTab(){return `<section class="page-heading"><span class="eyebrow">Configuration du service</span><h1>Protection</h1><p class="muted">Contrôlez les accès et les salles disponibles.</p></section><div class="management-grid"><section class="manage-card"><h2>Règles d’accès</h2>${[['guests_blocked','Bloquer l’accès des invités'],['approval_required','Approbation professeur obligatoire'],['maintenance','Mode maintenance']].map(([key,label])=>`<label class="toggle-row"><span>${label}</span><input type="checkbox" data-setting="${key}" ${settings[key]?'checked':''}></label>`).join('')}<p class="tiny muted">Les modifications sont vérifiées par Supabase.</p></section><section class="manage-card"><h2>Salles</h2><div id="room-list" class="room-chips"></div><form id="room-form" class="inline-form"><input name="room" maxlength="30" required placeholder="Ajouter une salle"><button class="button button-secondary" type="submit">Ajouter</button></form></section><section class="manage-card wide-card"><h2>Comptes en attente</h2><div id="pending-list"></div></section></div>`;}
function renderAdminTab(){return `<section class="page-heading"><span class="eyebrow">Administration</span><h1>Administrateur</h1><p class="muted">Gestion des comptes et des autorisations d’inscription.</p></section><div class="management-grid"><section class="manage-card wide-card"><h2>Comptes utilisateurs</h2><div id="people-list"></div></section><section class="manage-card wide-card"><h2>Adresses autorisées</h2><p class="muted">Une liste vide laisse les inscriptions ouvertes.</p><form id="allow-form" class="inline-form"><input name="email" type="email" required maxlength="100" placeholder="Adresse e-mail de l’établissement"><button class="button button-secondary" type="submit">Autoriser l’adresse</button></form><p class="tiny muted">Les comptes invités sont masqués dans cette liste.</p></section></div>`;}
function renderRoomList(){const el=document.querySelector('#room-list');if(el)el.innerHTML=rooms.map(room=>`<span>${esc(room.name)}${staff()?`<button type="button" data-action="delete-room" data-id="${room.id}" aria-label="Supprimer ${esc(room.name)}">×</button>`:''}</span>`).join('')||'<span>Aucune salle</span>';}
function renderPeople(){const list=document.querySelector('#people-list');if(list)list.innerHTML=people.filter(person=>person.role!=='guest').map(person=>`<div class="person-row"><span><strong>${esc(person.display_name)}</strong> ${badge(person.role)} ${person.approved?'':'<span class="badge badge-pending">À valider</span>'} ${person.blocked?'<span class="badge badge-blocked">Bloqué</span>':''}</span><span class="person-actions">${!person.approved?`<button type="button" class="text-button" data-action="approve" data-id="${person.id}">Approuver</button>`:''}<select data-person-role="${person.id}" aria-label="Rôle de ${esc(person.display_name)}">${['student','professor','admin'].map(value=>`<option value="${value}" ${person.role===value?'selected':''}>${ROLES[value]}</option>`).join('')}</select><button type="button" class="text-button danger-text" data-action="block" data-id="${person.id}">${person.blocked?'Débloquer':'Bloquer'}</button></span></div>`).join('')||'<p class="muted">Aucun compte utilisateur.</p>';
 const pending=document.querySelector('#pending-list');if(pending)pending.innerHTML=people.filter(person=>person.role!=='guest'&&!person.approved).map(person=>`<div class="person-row"><span>${esc(person.display_name)} ${badge(person.role)}</span><button type="button" class="button button-secondary button-small" data-action="approve" data-id="${person.id}">Approuver</button></div>`).join('')||'<p class="muted">Aucun compte en attente.</p>';}
async function signedPhoto(path){if(!path)return '';const {data,error}=await db.storage.from('equipment-photos').createSignedUrl(path,3600);return error?'':data.signedUrl;}
async function renderItemCards(){const container=document.querySelector('#items-list');if(!container)return;const filter=document.querySelector('#room-filter')?.value||'';const rows=items.filter(item=>!filter||item.room===filter);if(!rows.length){container.innerHTML='<div class="empty-state">Aucun matériel actuellement pris.</div>';return;}container.innerHTML='<div class="empty-state">Chargement…</div>';const cards=await Promise.all(rows.map(async item=>{const photo=await signedPhoto(item.photo_path);const loanLog=logs.find(log=>log.item_id===item.id&&log.action==='Pris');const takenBy=loanLog?.profiles?.display_name||'Utilisateur';return `<article class="item-card">${photo?`<img class="item-photo" src="${photo}" alt="Photo du matériel">`:'<div class="item-photo placeholder-photo" aria-hidden="true">—</div>'}<div class="item-info"><div class="item-title"><h3>${esc(item.name)}</h3><span class="room-pill">${esc(item.room)}</span></div><p>Pris par <strong>${esc(takenBy)}</strong></p><p class="tiny muted">${dateText(item.taken_at)}</p><button type="button" class="button button-return" data-action="return" data-id="${item.id}">Indiquer comme rangé</button>${staff()?`<button type="button" class="text-button report-link" data-action="report-item" data-id="${item.id}">Signaler cet emprunt</button>`:''}</div></article>`;}));if(document.querySelector('#items-list')===container)container.innerHTML=cards.join('');}
async function renderLogRows(){const container=document.querySelector('#logs-list');if(!container)return;const token=++logRenderToken;const source=role()==='student'?logs.filter(entry=>today(entry.created_at)):logs;const query=document.querySelector('#log-search')?.value.toLowerCase()||'';const rows=source.filter(entry=>`${entry.action} ${entry.item_name} ${entry.room} ${entry.profiles?.display_name||''}`.toLowerCase().includes(query));if(!rows.length){container.innerHTML='<div class="empty-state">Aucune activité à afficher.</div>';return;}container.innerHTML='<div class="empty-state">Chargement du journal…</div>';const photoUrls=await Promise.all(rows.map(entry=>signedPhoto(entry.item?.photo_path)));if(token!==logRenderToken||!document.querySelector('#logs-list'))return;container.innerHTML=`<table><thead><tr><th>Action</th><th>Photo</th><th>Matériel</th><th>Salle</th><th>Personne</th><th>Date et heure</th>${staff()?'<th>Signalement</th>':''}</tr></thead><tbody>${rows.map((entry,index)=>`<tr><td><span class="action-dot ${entry.action==='Pris'?'dot-out':'dot-in'}"></span>${esc(entry.action)}</td><td>${photoUrls[index]?`<a href="${photoUrls[index]}" target="_blank" rel="noopener noreferrer" aria-label="Ouvrir la photo du matériel"><img class="log-photo" src="${photoUrls[index]}" alt="Photo de ${esc(entry.item_name)}" loading="lazy"></a>`:'<span class="no-photo">—</span>'}</td><td>${esc(entry.item_name)}</td><td>${esc(entry.room)}</td><td>${esc(entry.profiles?.display_name||'Utilisateur')}</td><td>${dateText(entry.created_at)}</td>${staff()?`<td><button type="button" class="icon-button" data-action="report-log" data-id="${entry.id}">Signaler</button></td>`:''}</tr>`).join('')}</tbody></table>`;}
function openModal(title,content,wide=false){document.querySelector('#dialog-root')?.remove();const root=document.createElement('div');root.id='dialog-root';root.className='modal-backdrop';root.innerHTML=`<section class="modal-card ${wide?'modal-wide':''}" role="dialog" aria-modal="true" aria-labelledby="modal-title"><div class="modal-heading"><h2 id="modal-title">${esc(title)}</h2><button type="button" class="icon-button modal-close" data-action="close-modal" aria-label="Fermer">Fermer</button></div><div class="modal-content">${content}</div></section>`;root.addEventListener('click',event=>{if(event.target===root)root.remove();});document.body.append(root);root.querySelector('input,textarea,button')?.focus();}
function openReportForm(log){const actor=log.profiles?.display_name||'Utilisateur';openModal('Signaler un journal',`<div class="report-context"><dl><dt>Action</dt><dd>${esc(log.action)}</dd><dt>Matériel</dt><dd>${esc(log.item_name)}</dd><dt>Salle</dt><dd>${esc(log.room)}</dd><dt>Personne concernée</dt><dd>${esc(actor)}</dd><dt>Date de l’action</dt><dd>${dateText(log.created_at)}</dd></dl></div><form id="report-form" data-log-id="${esc(log.id)}" class="auth-form"><label for="report-reason">Raison du signalement</label><textarea id="report-reason" name="reason" maxlength="500" required placeholder="Expliquez clairement le problème constaté"></textarea><button class="button button-primary full" type="submit">Envoyer le signalement</button></form>`);}
async function openReportViewer(){await refresh();const body=reports.length?reports.map(report=>`<article class="report-detail"><div class="report-detail-top"><strong>${esc(report.title)}</strong><span>${dateText(report.created_at)}</span></div><dl><dt>Action</dt><dd>${esc(report.action||'—')}</dd><dt>Matériel</dt><dd>${esc(report.item_name||'????')}</dd><dt>Salle</dt><dd>${esc(report.room||'????')}</dd><dt>Personne liée à l’action</dt><dd>${esc(report.actor_name||'Utilisateur')}</dd><dt>Signalé par</dt><dd>${esc(report.profiles?.display_name||'Professeur')}</dd><dt>Date du signalement</dt><dd>${dateText(report.created_at)}</dd><dt>Raison</dt><dd>${esc(report.reason||report.details||'Aucune raison renseignée')}</dd></dl>${isAdmin()?`<button type="button" class="button button-quiet button-small" data-action="delete-report" data-id="${report.id}">Supprimer le signalement</button>`:''}</article>`).join(''):'<div class="empty-state">Aucun signalement en attente.</div>';openModal('Signalements',`<div class="report-list-modal">${body}</div>`,true);}
async function uploadPhoto(){if(!photoFile)return null;const ext=photoFile.type==='image/png'?'png':photoFile.type==='image/webp'?'webp':'jpg';const path=`${user.id}/${crypto.randomUUID()}.${ext}`;const {error}=await db.storage.from('equipment-photos').upload(path,photoFile,{contentType:photoFile.type,upsert:false});if(error)throw error;return path;}

app.addEventListener('submit',async event=>{
 const form=event.target;if(!(form instanceof HTMLFormElement))return;event.preventDefault();if(busyActions.has(form))return;busyActions.add(form);const submit=form.querySelector('[type="submit"]');if(submit){submit.disabled=true;submit.dataset.originalText=submit.textContent;submit.textContent='Enregistrement…';}const data=new FormData(form);
 try{
  if(form.id==='guest-form'){const name=String(data.get('name')||'').trim().slice(0,60);if(!name)return;const {error}=await db.auth.signInAnonymously({options:{data:{display_name:name}}});if(error)throw error;await initializeSession();return;}
  if(form.id==='auth-form'){const email=String(data.get('email')||'').trim().toLowerCase(),password=String(data.get('password')||'');if(form.dataset.kind==='register'){const {data:result,error}=await db.auth.signUp({email,password,options:{data:{display_name:email,campus_id:email}}});if(error)throw error;if(result.session)await initializeSession();else notify('Compte créé. Vérifiez la configuration de confirmation e-mail dans Supabase.');}else{const {error}=await db.auth.signInWithPassword({email,password});if(error)throw error;await initializeSession();}return;}
  if(form.id==='take-form'){if(settings.guests_blocked&&role()==='guest')throw new Error('Les invités sont bloqués.');let path=null;if(photoFile){try{path=await uploadPhoto();}catch(error){console.warn(error);notify('Photo non envoyée ; emprunt enregistré sans photo.');}}const {error}=await db.rpc('take_item',{p_name:String(data.get('name')||'').trim()||'????',p_room:String(data.get('room')||'').trim()||'????',p_photo_path:path});if(error)throw error;photoFile=null;photoUrl='';await refresh();notify('Matériel ajouté.');return;}
  if(form.id==='report-form'){const log=logs.find(entry=>entry.id===form.dataset.logId);if(!log)throw new Error('Journal introuvable. Actualisez la page.');const reason=String(data.get('reason')||'').trim();if(!reason)return;const {error}=await db.from('reports').insert({title:`${log.action} — ${log.item_name}`,details:reason,reason,item_id:log.item_id,item_name:log.item_name,room:log.room,action:log.action,actor_name:log.profiles?.display_name||'Utilisateur',created_by:user.id});if(error)throw error;document.querySelector('#dialog-root')?.remove();await refresh();notify('Signalement envoyé aux professeurs.');return;}
  if(form.id==='room-form'){const {error}=await db.from('rooms').insert({name:String(data.get('room')).trim()});if(error)throw error;await refresh();return;}
  if(form.id==='allow-form'){const {error}=await db.rpc('add_allowed_identifier',{p_identifier:String(data.get('email')).trim().toLowerCase()});if(error)throw error;await refresh();notify('Adresse autorisée.');}
 }catch(error){showError(error);}finally{busyActions.delete(form);if(submit&&submit.isConnected){submit.disabled=false;submit.textContent=submit.dataset.originalText||submit.textContent;delete submit.dataset.originalText;}}
});
app.addEventListener('input',event=>{if(event.target.id==='log-search')renderLogRows();});
app.addEventListener('change',async event=>{try{if(event.target.id==='room-filter')renderItemCards();if(event.target.dataset.setting){const {error}=await db.rpc('update_site_setting',{p_key:event.target.dataset.setting,p_value:event.target.checked});if(error)throw error;await refresh();}if(event.target.dataset.personRole){const {error}=await db.rpc('set_profile_role',{p_user_id:event.target.dataset.personRole,p_role:event.target.value});if(error)throw error;await refresh();}}catch(error){showError(error);await refresh();}});
document.addEventListener('keydown',event=>{if(event.key==='Escape')document.querySelector('#dialog-root')?.remove();});
document.addEventListener('click',async event=>{
 const button=event.target.closest('[data-action]');if(!button)return;const action=button.dataset.action;if(busyActions.has(button))return;busyActions.add(button);if(button.dataset.originalLabel===undefined)button.dataset.originalLabel=button.textContent;button.disabled=true;
 try{
  if(action==='auth-mode'){authMode=button.dataset.mode;renderAuth();return;}
  if(action==='tab'){currentTab=button.dataset.tab;render();return;}
  if(action==='logout'){try{await db.auth.signOut({scope:'local'});}catch(error){console.warn('Session locale Supabase:',error);}user=null;profile=null;settings={};items=[];logs=[];rooms=[];people=[];reports=[];photoFile=null;photoUrl='';authMode='guest';currentTab='add';render();notify('Vous êtes déconnecté.');return;}
  if(action==='photo'){cameraInput.click();return;}
  if(action==='remove-photo'){photoFile=null;photoUrl='';renderTab();return;}
  if(action==='close-modal'){document.querySelector('#dialog-root')?.remove();return;}
  if(action==='open-reports'){await openReportViewer();return;}
  if(action==='report-log'){const log=logs.find(row=>row.id===button.dataset.id);if(log)openReportForm(log);return;}
  if(action==='report-item'){const item=items.find(row=>row.id===button.dataset.id);const log=logs.find(row=>row.item_id===item?.id&&row.action==='Pris');if(log)openReportForm(log);else notify('Aucune entrée de journal ne correspond à cet emprunt.');return;}
  if(action==='return'){const {error}=await db.rpc('return_item',{p_item_id:button.dataset.id});if(error)throw error;await refresh();notify('Retour enregistré.');return;}
  if(action==='approve'){const {error}=await db.rpc('approve_profile',{p_user_id:button.dataset.id});if(error)throw error;await refresh();return;}
  if(action==='block'){const person=people.find(row=>row.id===button.dataset.id);const {error}=await db.rpc('set_profile_blocked',{p_user_id:button.dataset.id,p_blocked:!person?.blocked});if(error)throw error;await refresh();return;}
  if(action==='delete-room'){const {error}=await db.from('rooms').delete().eq('id',button.dataset.id);if(error)throw error;await refresh();return;}
  if(action==='delete-report'){const {error}=await db.from('reports').delete().eq('id',button.dataset.id);if(error)throw error;await openReportViewer();}
 }catch(error){showError(error);}finally{busyActions.delete(button);if(button.isConnected){button.disabled=false;}}
});
cameraInput.addEventListener('change',()=>{const file=cameraInput.files?.[0];if(!file)return;if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>2*1024*1024){notify('Choisissez une image JPEG, PNG ou WebP de 2 Mo maximum.');cameraInput.value='';return;}photoFile=file;photoUrl=URL.createObjectURL(file);renderTab();});
async function initializeSession(){const {data:{session},error}=await db.auth.getSession();if(error)throw error;user=session?.user||null;if(!user){profile=null;render();return;}await loadData();if(profile.blocked){await db.auth.signOut({scope:'local'});user=null;profile=null;notify('Ce compte est bloqué.');}render();}
async function start(){if(!SUPABASE_URL.startsWith('https://')||SUPABASE_URL.includes('VOTRE-PROJET')||SUPABASE_ANON_KEY.length<20||SUPABASE_ANON_KEY.includes('VOTRE_CLE')){app.innerHTML='<section class="status-shell"><div class="status-card"><h1>Configuration Supabase requise</h1><p>Renseignez l’URL du projet et la clé publishable dans supabase-config.js.</p></div></section>';return;}db=createClient(SUPABASE_URL,SUPABASE_ANON_KEY,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});db.auth.onAuthStateChange((event,session)=>{if(event==='SIGNED_OUT'){user=null;profile=null;authMode='guest';render();}});await initializeSession();}
start().catch(showError);
