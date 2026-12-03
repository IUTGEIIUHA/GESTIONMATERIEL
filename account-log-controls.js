// Load the saved tab so returning from a full-page auth refresh stays on the
// operation the user was performing (verification/deletion), rather than Add.
let restorePending = false;
try { restorePending = sessionStorage.getItem('materiel-restore-tab') === '1'; } catch {}
function restoreTabIfNeeded() {
  if (!restorePending) return;
  const tab = document.querySelector('.main-tab.selected') || document.querySelector('.main-tab[data-tab="logs"]');
  if (!tab) return;
  restorePending = false;
  try { sessionStorage.removeItem('materiel-restore-tab'); } catch {}
  // The main module starts on Add after a document reload. Set its nav through
  // the actual button to keep state transitions owned by the application.
  const logsTab = document.querySelector('.main-tab[data-tab="logs"]');
  if (logsTab && !logsTab.classList.contains('selected')) logsTab.click();
}
function saveTabBeforeReload() {
  try { sessionStorage.setItem('materiel-restore-tab','1'); } catch {}
}
