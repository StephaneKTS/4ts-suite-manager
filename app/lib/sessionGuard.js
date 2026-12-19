'use client';

const CLE_SESSION_ACTIVE = '4ts_session_active';
const CLE_LAST_ACTIVE = '4ts_last_active_at';
const CLE_CLOSED_AT = '4ts_closed_at';
export const DUREE_MAX_ABSENCE_MS = 10 * 60 * 1000; // 10 minutes

const CLES_SESSION_LOCAL = [
  'utilisateurConnecte',
  'emailConnecte',
  'telephoneConnecte',
  'utilisateurId',
  'roleUtilisateur',
  'entrepriseId',
  'utilisateur_connecte',
  'permissions_utilisateur',
  'moduleActif',
  'module_actif',
  '4ts_connexion_hors_ligne',
];

export function marquerSessionActive() {
  if (typeof window === 'undefined') return;
  const maintenant = Date.now();
  try {
    sessionStorage.setItem(CLE_SESSION_ACTIVE, '1');
    localStorage.setItem(CLE_LAST_ACTIVE, String(maintenant));
    localStorage.removeItem(CLE_CLOSED_AT);
  } catch (e) {}
}

export function toucherActiviteSession() {
  if (typeof window === 'undefined') return;
  try {
    if (sessionStorage.getItem(CLE_SESSION_ACTIVE) === '1') {
      localStorage.setItem(CLE_LAST_ACTIVE, String(Date.now()));
    }
  } catch (e) {}
}

export function marquerFermetureApplication() {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(CLE_CLOSED_AT, String(Date.now()));
    sessionStorage.removeItem(CLE_SESSION_ACTIVE);
  } catch (e) {}
}

export function purgerSessionActive(supabaseClient = null) {
  if (typeof window === 'undefined') return;
  try {
    sessionStorage.removeItem(CLE_SESSION_ACTIVE);
    localStorage.removeItem(CLE_LAST_ACTIVE);
    CLES_SESSION_LOCAL.forEach((cle) => localStorage.removeItem(cle));
    Object.keys(localStorage).forEach((cle) => {
      if (cle.startsWith('sb-') && cle.endsWith('-auth-token')) {
        localStorage.removeItem(cle);
      }
    });
  } catch (e) {}

  if (supabaseClient?.auth?.signOut) {
    Promise.resolve(supabaseClient.auth.signOut({ scope: 'local' })).catch(() => {});
  }
}

export function verifierSessionExpireeOuFermee() {
  if (typeof window === 'undefined') return true;
  try {
    const active = sessionStorage.getItem(CLE_SESSION_ACTIVE) === '1';
    const closedAt = Number(localStorage.getItem(CLE_CLOSED_AT) || '0');
    const lastActive = Number(localStorage.getItem(CLE_LAST_ACTIVE) || '0');
    const maintenant = Date.now();

    // Fermée par la croix / redémarrage ET revenue plus de 10 min après
    if (closedAt > 0 && maintenant - closedAt >= DUREE_MAX_ABSENCE_MS) {
      return true;
    }

    // Pas de session active dans l'onglet/fenêtre courant
    if (!active) {
      return true;
    }

    // Inactivité / absence supérieure à 10 minutes
    if (!lastActive || maintenant - lastActive >= DUREE_MAX_ABSENCE_MS) {
      return true;
    }

    return false;
  } catch (e) {
    return true;
  }
}