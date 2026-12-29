'use client';

const CLE_SESSION_ACTIVE = '4ts_session_active';
const CLE_LAST_ACTIVE = '4ts_last_active_at';
const CLE_CLOSED_AT = '4ts_closed_at';
const CLE_RELOAD_UNTIL = '4ts_reload_until_at';
const CLE_HEARTBEAT_TS = '4ts_session_alive_ts';
const CLE_DASH_ACTIVITY = '4ts_session_last_activity';
const CLE_DASH_CLOSED = '4ts_app_closed';

export const DUREE_MAX_ABSENCE_MS = 0; // Pas de déconnexion automatique par inactivité
export const FENETRE_RELOAD_MS = 30 * 1000; // Fenêtre de grâce pour absorber un reload() ou switch d'entreprise

const CLES_SESSION_LOCAL = [
  'utilisateurConnecte',
  'emailConnecte',
  'telephoneConnecte',
  'utilisateurId',
  'roleUtilisateur',
  'entrepriseId',
  'entreprise_id',
  'id_entreprise',
  'utilisateur_connecte',
  '4ts_user',
  '4ts_user_email',
  '4ts_session_token',
  'permissions_utilisateur',
  'moduleActif',
  'module_actif',
  'partenaire_livraison_session',
  'partenaire_livraison_matrice',
  '4ts_connexion_hors_ligne',
  '4ts_mode_lecture_seule',
  '4ts_licence_expiree',
  CLE_LAST_ACTIVE,
  CLE_CLOSED_AT,
  CLE_RELOAD_UNTIL,
  CLE_HEARTBEAT_TS,
  CLE_DASH_ACTIVITY,
  CLE_DASH_CLOSED,
];

function possedeIdentiteLocale() {
  if (typeof window === 'undefined') return false;
  try {
    return Boolean(
      localStorage.getItem('entrepriseId') ||
        localStorage.getItem('entreprise_id') ||
        localStorage.getItem('id_entreprise') ||
        localStorage.getItem('utilisateurConnecte') ||
        localStorage.getItem('utilisateur_connecte') ||
        localStorage.getItem('emailConnecte') ||
        localStorage.getItem('telephoneConnecte') ||
        localStorage.getItem('partenaire_livraison_session')
    );
  } catch (e) {
    return false;
  }
}

function estNavigationReload() {
  if (typeof window === 'undefined') return false;
  try {
    const navEntries = performance.getEntriesByType?.('navigation');
    if (Array.isArray(navEntries) && navEntries.length > 0) {
      return navEntries[0].type === 'reload';
    }
  } catch (e) {}
  return false;
}

export function marquerSessionActive() {
  if (typeof window === 'undefined') return;
  const maintenant = Date.now();
  try {
    sessionStorage.setItem(CLE_SESSION_ACTIVE, '1');
    sessionStorage.setItem(CLE_DASH_ACTIVITY, String(maintenant));
    sessionStorage.removeItem(CLE_DASH_CLOSED);
    localStorage.setItem(CLE_LAST_ACTIVE, String(maintenant));
    localStorage.setItem(CLE_HEARTBEAT_TS, String(maintenant));
    localStorage.removeItem(CLE_CLOSED_AT);
    localStorage.removeItem(CLE_RELOAD_UNTIL);
  } catch (e) {}
}

export function preparerRechargementSession() {
  if (typeof window === 'undefined') return;
  const maintenant = Date.now();
  try {
    sessionStorage.setItem(CLE_SESSION_ACTIVE, '1');
    sessionStorage.setItem(CLE_DASH_ACTIVITY, String(maintenant));
    sessionStorage.removeItem(CLE_DASH_CLOSED);
    localStorage.setItem(CLE_LAST_ACTIVE, String(maintenant));
    localStorage.setItem(CLE_HEARTBEAT_TS, String(maintenant));
    localStorage.removeItem(CLE_CLOSED_AT);
    localStorage.setItem(CLE_RELOAD_UNTIL, String(maintenant + FENETRE_RELOAD_MS));
  } catch (e) {}
}

export function toucherActiviteSession() {
  if (typeof window === 'undefined') return;
  const maintenant = Date.now();
  try {
    sessionStorage.setItem(CLE_SESSION_ACTIVE, '1');
    sessionStorage.setItem(CLE_DASH_ACTIVITY, String(maintenant));
    sessionStorage.removeItem(CLE_DASH_CLOSED);
    localStorage.setItem(CLE_LAST_ACTIVE, String(maintenant));
    localStorage.setItem(CLE_HEARTBEAT_TS, String(maintenant));
  } catch (e) {}
}

export function marquerFermetureApplication() {
  if (typeof window === 'undefined') return;
  const maintenant = Date.now();
  try {
    const reloadUntil = Number(localStorage.getItem(CLE_RELOAD_UNTIL) || '0');
    if (reloadUntil > maintenant) {
      return;
    }
    localStorage.setItem(CLE_CLOSED_AT, String(maintenant));
    sessionStorage.setItem(CLE_DASH_CLOSED, '1');
  } catch (e) {}
}

export function purgerSessionActive(supabaseClient = null) {
  if (typeof window === 'undefined') return;
  try {
    sessionStorage.removeItem(CLE_SESSION_ACTIVE);
    sessionStorage.removeItem(CLE_DASH_ACTIVITY);
    sessionStorage.removeItem(CLE_DASH_CLOSED);
    sessionStorage.removeItem('4ts_session_token');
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
  if (typeof window === 'undefined') return false;
  try {
    if (!possedeIdentiteLocale()) {
      return true;
    }

    const maintenant = Date.now();
    const reloadUntil = Number(localStorage.getItem(CLE_RELOAD_UNTIL) || '0');
    const closedAt = Number(localStorage.getItem(CLE_CLOSED_AT) || '0');
    const dashClosed = sessionStorage.getItem(CLE_DASH_CLOSED) === '1';
    const sessionActive = sessionStorage.getItem(CLE_SESSION_ACTIVE) === '1';

    if (reloadUntil > maintenant || estNavigationReload()) {
      sessionStorage.setItem(CLE_SESSION_ACTIVE, '1');
      sessionStorage.removeItem(CLE_DASH_CLOSED);
      localStorage.removeItem(CLE_RELOAD_UNTIL);
      localStorage.removeItem(CLE_CLOSED_AT);
      localStorage.setItem(CLE_LAST_ACTIVE, String(maintenant));
      localStorage.setItem(CLE_HEARTBEAT_TS, String(maintenant));
      return false;
    }

    if (closedAt > 0 || dashClosed || !sessionActive) {
      return true;
    }

    localStorage.setItem(CLE_LAST_ACTIVE, String(maintenant));
    localStorage.setItem(CLE_HEARTBEAT_TS, String(maintenant));
    return false;
  } catch (e) {
    return false;
  }
}