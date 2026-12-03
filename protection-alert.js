// Show an explicit, accessible confirmation only after Supabase has persisted an enabled protection setting.
const settingMessages = {
  guests_blocked: ['Accès invité bloqué', 'Les sessions invitées ne peuvent plus utiliser les fonctions protégées par ce réglage.'],
  approval_required: ['Vérification des comptes activée', 'Les nouvelles inscriptions resteront en attente jusqu’à leur validation par un professeur ou un administrateur.'],
  maintenance: ['Mode maintenance activé', 'Le site est maintenant réservé aux administrateurs jusqu’à la désactivation de ce mode.']
};
let activeAlert = false;
function showProtectionAlert(key) {
  if (activeAlert) return;
  const [title, description] = settingMessages[key] || ['Protection activée', 'Le réglage a été enregistré.'];
  const backdrop = document.createElement('div');
  backdrop.className = 'protection-alert-backdrop';
  backdrop.setAttribute('role', 'presentation');
  backdrop.innerHTML = `<section class="protection-alert" role="alertdialog" aria-modal="true" aria-labelledby="protection-alert-title" aria-describedby="protection-alert-description"><div class="protection-alert-mark" aria-hidden="true"></div><span class="eyebrow">Réglage enregistré</span><h2 id="protection-alert-title"></h2><p id="protection-alert-description"></p><button type="button" class="button button-primary" data-protection-dismiss>Compris</button></section>`;
  backdrop.querySelector('#protection-alert-title').textContent = title;
  backdrop.querySelector('#protection-alert-description').textContent = description;
  const dismiss = () => { backdrop.remove(); activeAlert = false; document.removeEventListener('keydown', onKeydown); };
  const onKeydown = event => { if (event.key === 'Escape') dismiss(); };
  backdrop.addEventListener('click', event => { if (event.target === backdrop || event.target.closest('[data-protection-dismiss]')) dismiss(); });
  document.addEventListener('keydown', onKeydown);
  document.body.append(backdrop);
  backdrop.querySelector('button').focus();
  activeAlert = true;
}

document.addEventListener('change', event => {
  const control = event.target;
  const setting = control?.dataset?.setting;
  if (!setting || !control.checked) return;
  // The app refreshes the form from Supabase after its RPC resolves. A checked,
  // newly rendered control therefore confirms persistence; a rejected update resets it.
  window.setTimeout(() => {
    const persisted = document.querySelector(`[data-setting="${CSS.escape(setting)}"]`);
    if (persisted?.checked) showProtectionAlert(setting);
  }, 900);
}, true);
