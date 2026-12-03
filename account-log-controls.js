import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './supabase-config.js';

// The main app keeps its Supabase client private in its module scope. Reuse its
// persisted login in a client with a separate storage key for these enhancements.
const projectRef = new URL(SUPABASE_URL).hostname.split('.')[0];
const persistedKey = `sb-${projectRef}-auth-token`;
let enhancementDb = null;
let profile = null;
let busy = false;
const roleNames = { admin:'Administrateur', professor:'Professeur', student:'Étudiant', pending_student:'Étudiant en attente', guest:'Invité' };
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const formatDate = value => value ? new Intl.DateTimeFormat('fr-FR',{dateStyle:'short',timeStyle:'short'}).format(new Date(value)) : '—';
function notice(message, error=false) {
  let element = document.querySelector('#admin-log-notice');
  if (!element) { element=document.createElement('div'); element.id='admin-log-notice'; element.className='admin-log-notice'; element.setAttribute('role','status'); document.body.append(element); }
  element.textContent=message; element.classList.toggle('error',error); element.classList.add('visible');
  clearTimeout(element.timer); element.timer=setTimeout(()=>element.classList.remove('visible'),4500);
}
async function getClient() {
  if (enhancementDb) return enhancementDb;
  enhancementDb=createClient(SUPABASE_URL,SUPABASE_ANON_KEY,{auth:{persistSession:false,autoRefreshToken:false,storageKey:`${persistedKey}-enhancements`}});
  let stored;
  try { stored=JSON.parse(localStorage.getItem(persistedKey)||'null'); } catch { stored=null; }
  if (!stored?.access_token || !stored?.refresh_token) throw new Error('Session introuvable. Déconnectez-vous puis reconnectez-vous.');
  const {error}=await enhancementDb.auth.setSession({access_token:stored.access_token,refresh_token:stored.refresh_token});
  if(error) throw error;
  const {data,error:authError}=await enhancementDb.auth.getUser();
  if(authError) throw authError;
  const {data:profileData,error:profileError}=await enhancementDb.from('profiles').select('id,role,display_name').eq('id',data.user.id).single();
  if(profileError) throw profileError;
  profile=profileData;
  return enhancementDb;
}
function addAdminUserTools() {
  if(profile?.role!=='admin') return;
  const list=document.querySelector('#people-list');
  if(!list) return;
  const card=list.closest('.manage-card');
  if(!card) return;
  let filter=card.querySelector('#account-role-filter');
  if(!filter) {
    filter=document.createElement('select'); filter.id='account-role-filter'; filter.className='search-input account-role-filter';
    filter.setAttribute('aria-label','Filtrer les comptes par rôle ou statut');
    filter.innerHTML='<option value="all">Tous les comptes (hors invités)</option><option value="admin">Administrateurs</option><option value="professor">Professeurs</option><option value="student">Étudiants</option><option value="pending_student">Étudiants en attente</option><option value="blocked">Comptes bloqués</option>';
    list.before(filter);
    filter.addEventListener('change',()=>filterUserRows(filter.value));
  }
  list.querySelectorAll('.person-row').forEach(row=>{
    const roleBadge=row.querySelector('.badge');
    const select=row.querySelector('select[data-person-role]');
    const id=select?.dataset.personRole;
    if(!id||row.querySelector('[data-enhanced-delete-user]')) return;
    const button=document.createElement('button'); button.type='button'; button.className='text-button danger-text'; button.textContent='Supprimer le compte'; button.dataset.enhancedDeleteUser=id;
    row.querySelector('.person-actions')?.append(button);
  });
  filterUserRows(filter.value);
}
function filterUserRows(value) {
  const list=document.querySelector('#people-list'); if(!list)return;
  list.querySelectorAll('.person-row').forEach(row=>{
    const roleSelect=row.querySelector('select[data-person-role]');
    const roleValue=roleSelect?.value||'';
    const blocked=Boolean(row.querySelector('.badge-blocked'));
    row.hidden=value==='blocked'?!blocked:value==='all'?false:roleValue!==value;
  });
}
async function decorateLogRows() {
  const table=document.querySelector('#logs-list table');
  if(!table)return;
  let client;
  try { client=await getClient(); } catch { return; }
  const {data:sessionData}=await client.auth.getSession();
  const actorId=sessionData.session?.user?.id;
  const staff=['admin','professor'].includes(profile?.role);
  const {data:rows,error}=await client.from('logs').select('id,item_id,item_name,room,action,actor_id,created_at,returned_by,returned_at,verified_at,verified_by_name');
  if(error){console.warn('Log metadata:',error);return;}
  let reportRows=[];
  if(staff) {
    const {data,error:reportError}=await client.from('reports').select('id,item_id,reason,details,created_at,reporter:profiles!reports_created_by_fkey(display_name)');
    if(!reportError)reportRows=reportRows.concat(reportRows, data||[]);
  }
  const body=table.querySelector('tbody');
  if(!body)return;
  for(const tr of body.rows) {
    const cells=[...tr.cells];
    if(cells.length<6)continue;
    const itemName=cells[2].textContent.trim(), room=cells[3].textContent.trim(), borrower=cells[4].textContent.trim(), date=cells[5].textContent.trim();
    const log=(rows||[]).find(candidate=>candidate.item_name===itemName && candidate.room===room && formatDate(candidate.created_at)===date && (!borrower||borrower==='Utilisateur'))
      || (rows||[]).find(candidate=>candidate.item_name===itemName && candidate.room===room && formatDate(candidate.created_at)===date);
    if(!log)continue;
    const logReports=reportRows.filter(report=>report.item_id===log.item_id);
    if(log.verified_at) {
      tr.classList.add('log-verified');
      let meta=cells[0].querySelector('.log-verification-meta');
      if(!meta){meta=document.createElement('small');meta.className='log-verification-meta';cells[0].append(meta);}
      meta.textContent=`Vérifié par ${log.verified_by_name||'Personnel'} · ${formatDate(log.verified_at)}`;
    }
    if(staff&&logReports.length) {
      tr.classList.add('log-reported');
      const report=logReports[0];
      let meta=cells[0].querySelector('.log-report-meta');
      if(!meta){meta=document.createElement('small');meta.className='log-report-meta';cells[0].append(meta);}
      meta.textContent=`Signalé par ${report.reporter?.display_name||'Personnel'} : ${report.reason||report.details||'—'}`;
    }
    let actionCell=tr.querySelector('.log-extra-actions');
    if(!actionCell){actionCell=document.createElement('td');actionCell.className='log-extra-actions';tr.append(actionCell);}
    if(staff&&!log.verified_at&&!actionCell.querySelector('[data-verify-log]')) {
      const verify=document.createElement('button');verify.type='button';verify.className='button button-verify button-small';verify.textContent='Vérifier';verify.dataset.verifyLog=log.id;actionCell.append(verify);
    }
    if((profile?.role==='student'&&log.actor_id===actorId)||profile?.role==='admin') {
      if(!actionCell.querySelector('[data-delete-log]')) {const remove=document.createElement('button');remove.type='button';remove.className='button button-danger-outline button-small';remove.textContent='Supprimer';remove.dataset.deleteLog=log.id;remove.dataset.itemId=log.item_id||'';actionCell.append(remove);}
    }
  }
}
const observer=new MutationObserver(()=>{addAdminUserTools();decorateLogRows();});
observer.observe(document.body,{childList:true,subtree:true});

// Actions in the table are authenticated and authorization is checked again by SQL RPCs.
document.addEventListener('click',async event=>{
  const verifyButton=event.target.closest('[data-verify-log]');
  const deleteButton=event.target.closest('[data-delete-log]');
  const deleteUserButton=event.target.closest('[data-enhanced-delete-user]');
  const target=verifyButton||deleteButton||deleteUserButton;
  if(!target||busy)return;
  busy=true;target.disabled=true;
  try {
    const client=await getClient();
    if(verifyButton) {
      const {error}=await client.rpc('verify_equipment_log',{p_log_id:verifyButton.dataset.verifyLog});
      if(error)throw error;
      notice('Le journal est vérifié.');window.location.reload();return;
    }
    if(deleteButton) {
      if(!window.confirm('Supprimer définitivement cette ligne de journal et le matériel associé ?'))return;
      const {error}=await client.rpc('delete_equipment_log',{p_log_id:deleteButton.dataset.deleteLog});
      if(error)throw error;
      notice('Ligne de journal supprimée.');window.location.reload();return;
    }
    if(deleteUserButton) {
      const row=deleteUserButton.closest('.person-row');
      const userName=row?.querySelector('strong')?.textContent||'ce compte';
      if(!window.confirm(`Supprimer définitivement le compte de ${userName} ? Cette adresse pourra créer un nouveau compte ensuite.`))return;
      const {error}=await client.rpc('admin_delete_profile',{p_user_id:deleteUserButton.dataset.enhancedDeleteUser});
      if(error)throw error;
      notice('Compte supprimé.');window.location.reload();return;
    }
  } catch(error) { console.error(error);notice(error?.message||'Action impossible.',true); }
  finally {busy=false;if(target.isConnected)target.disabled=false;}
});
