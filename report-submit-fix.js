import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './supabase-config.js';

// The report dialog is attached to document.body, outside #app. A form submit
// listener on #app therefore never receives it and the browser navigates away.
// Capture the submit at document level and explicitly persist it through RLS.
const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
});
let noticeTimer;
function reportNotice(message, isError = false) {
  let node = document.querySelector('#report-submit-notice');
  if (!node) {
    node = document.createElement('div');
    node.id = 'report-submit-notice';
    node.className = 'report-submit-notice';
    node.setAttribute('role', 'status');
    node.setAttribute('aria-live', 'polite');
    document.body.append(node);
  }
  node.textContent = message;
  node.classList.toggle('error', isError);
  node.classList.add('visible');
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => node.classList.remove('visible'), 5000);
}

document.addEventListener('submit', async event => {
  const form = event.target;
  if (!(form instanceof HTMLFormElement) || form.id !== 'report-form') return;

  event.preventDefault();
  event.stopImmediatePropagation();
  if (form.dataset.saving === 'true') return;
  form.dataset.saving = 'true';

  const button = form.querySelector('button[type="submit"]');
  if (button) {
    button.disabled = true;
    button.dataset.originalText = button.textContent;
    button.textContent = 'Envoi en cours…';
  }

  try {
    const reason = String(new FormData(form).get('reason') || '').trim();
    const logId = form.dataset.logId;
    if (!logId) throw new Error('La ligne de journal associée est introuvable. Fermez puis rouvrez le formulaire.');
    if (!reason) throw new Error('Saisissez la raison du signalement.');
    if (reason.length > 300) throw new Error('La raison ne doit pas dépasser 300 caractères.');

    const { data: log, error: logError } = await supabase
      .from('logs')
      .select('id, action, item_id, item_name, room, actor_id, created_at, borrower:profiles!logs_actor_id_fkey(display_name)')
      .eq('id', logId)
      .single();
    if (logError) throw logError;

    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError) throw authError;
    if (!user) throw new Error('Votre session a expiré. Reconnectez-vous puis réessayez.');

    const report = {
      title: `${log.action} — ${log.item_name}`.slice(0, 100),
      details: reason,
      reason,
      item_id: log.item_id,
      item_name: log.item_name,
      room: log.room,
      action: log.action,
      actor_name: log.borrower?.display_name || 'Utilisateur',
      created_by: user.id
    };
    const { error: insertError } = await supabase.from('reports').insert(report);
    if (insertError) throw insertError;

    document.querySelector('#dialog-root')?.remove();
    reportNotice('Signalement enregistré. Actualisation de la liste…');
    // Reload only after a successful database insert, so the existing list and
    // report counter are reloaded from Supabase without a fragile stale cache.
    setTimeout(() => window.location.reload(), 800);
  } catch (error) {
    console.error('Échec de l’enregistrement du signalement :', error);
    reportNotice(error?.message || 'Le signalement n’a pas pu être enregistré.', true);
  } finally {
    delete form.dataset.saving;
    if (button?.isConnected) {
      button.disabled = false;
      button.textContent = button.dataset.originalText || 'Envoyer le signalement';
      delete button.dataset.originalText;
    }
  }
}, true);
