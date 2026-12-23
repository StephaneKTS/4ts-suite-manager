export function emettreMiseAJourDashboard(entrepriseId, source = 'ecriture') {
  if (typeof window === 'undefined' || !entrepriseId) return;

  const idEnt = String(entrepriseId).trim();
  if (!idEnt) return;

  const detail = {
    entrepriseId: idEnt,
    source,
    ts: Date.now(),
  };

  try {
    window.dispatchEvent(new CustomEvent('4ts:data-updated', { detail }));
  } catch {}

  try {
    localStorage.setItem(`4ts_sync_${idEnt}`, JSON.stringify(detail));
  } catch {}

  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const bc = new BroadcastChannel(`4ts_live_${idEnt}`);
      bc.postMessage({ type: 'data-updated', ...detail });
      bc.close();
    }
  } catch {}
}