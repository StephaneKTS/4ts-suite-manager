'use client';

const CLE_SESSION_ACTIVE = '4ts_session_active';
const CLE_LAST_ACTIVE = '4ts_last_active_at';
const CLE_CLOSED_AT = '4ts_closed_at';
const CLE_RELOAD_UNTIL = '4ts_reload_until_at';
const CLE_HEARTBEAT_TS = '4ts_session_alive_ts';
const CLE_DASH_ACTIVITY = '4ts_session_last_activity';
const CLE_DASH_CLOSED = '4ts_app_closed';

export const DUREE_MAX_ABSENCE_MS = 10 * 60 * 1000; // 10 minutes
export const FENETRE_RELOAD_MS = 15 * 1000; // 15 secondes pour absorber un reload()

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
  'permissions_utilisateur',
  'moduleActif',
  'module_actif',
  '4ts_connexion_hors_ligne',
  CLE_LAST_ACTIVE,
  CLE_CLOSED_AT,
  CLE_RELOAD_UNTIL,
  CLE_HEARTBEAT_TS,
  CLE_DASH_ACTIVITY,
  CLE_DASH_CLOSED,
];

function lireDerniereActiviteMs() {
  if (typeof window === 'undefined') return 0;
  const candidats = [
    Number(localStorage.getItem(CLE_LAST_ACTIVE) || '0'),
    Number(localStorage.getItem(CLE_HEARTBEAT_TS) || '0'),
    Number(sessionStorage.getItem(CLE_DASH_ACTIVITY) || '0'),
  ].filter((n) => Number.isFinite(n) && n > 0);
  return candidats.length > 0 ? Math.max(...candidats) : 0;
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
    localStorage.setItem(CLE_LAST_ACTIVE, String(maintenant));
    localStorage.setItem(CLE_HEARTBEAT_TS, String(maintenant));
    localStorage.setItem(CLE_RELOAD_UNTIL, String(maintenant + FENETRE_RELOAD_MS));
  } catch (e) {}
}

export function toucherActiviteSession() {
  if (typeof window === 'undefined') return;
  const maintenant = Date.now();
  try {
    if (sessionStorage.getItem(CLE_SESSION_ACTIVE) === '1') {
      sessionStorage.setItem(CLE_DASH_ACTIVITY, String(maintenant));
      localStorage.setItem(CLE_LAST_ACTIVE, String(maintenant));
      localStorage.setItem(CLE_HEARTBEAT_TS, String(maintenant));
    }
  } catch (e) {}
}

export function marquerFermetureApplication() {
  if (typeof window === 'undefined') return;
  const maintenant = Date.now();
  try {
    localStorage.setItem(CLE_CLOSED_AT, String(maintenant));
    sessionStorage.setItem(CLE_DASH_CLOSED, '1');
    // On ne purge pas sessionStorage ici afin qu'un reload() ou un changement de module
    // conserve la session si la fenêtre de grâce ou le délai de 10 min est respecté.
  } catch (e) {}
}

export function purgerSessionActive(supabaseClient = null) {
  if (typeof window === 'undefined') return;
  try {
    sessionStorage.removeItem(CLE_SESSION_ACTIVE);
    sessionStorage.removeItem(CLE_DASH_ACTIVITY);
    sessionStorage.removeItem(CLE_DASH_CLOSED);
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
    const maintenant = Date.now();
    const reloadUntil = Number(localStorage.getItem(CLE_RELOAD_UNTIL) || '0');
    const closedAt = Number(localStorage.getItem(CLE_CLOSED_AT) || '0');
    const lastActive = lireDerniereActiviteMs();
    const active = sessionStorage.getItem(CLE_SESSION_ACTIVE) === '1';

    // Fenêtre de grâce juste après un reload() (ex. basculement de module)
    if (reloadUntil > maintenant) {
      sessionStorage.setItem(CLE_SESSION_ACTIVE, '1');
      localStorage.removeItem(CLE_RELOAD_UNTIL);
      localStorage.removeItem(CLE_CLOSED_AT);
      localStorage.setItem(CLE_LAST_ACTIVE, String(maintenant));
      localStorage.setItem(CLE_HEARTBEAT_TS, String(maintenant));
      return false;
    }

    // Fermée / mise en veille ET revenue plus de 10 min après
    if (closedAt > 0 && maintenant - closedAt >= DUREE_MAX_ABSENCE_MS) {
      return true;
    }

    // Inactivité / absence supérieure à 10 minutes
    if (!lastActive || maintenant - lastActive >= DUREE_MAX_ABSENCE_MS) {
      return true;
    }

    // Si l'onglet a été rechargé dans les 10 min avec une identité locale toujours présente,
    // on réarme l'indicateur de session plutôt que de déconnecter brutalement.
    if (!active) {
      const aIdentiteLocale = Boolean(
        localStorage.getItem('entrepriseId') ||
          localStorage.getItem('entreprise_id') ||
          localStorage.getItem('utilisateurConnecte') ||
          localStorage.getItem('emailConnecte')
      );
      if (!aIdentiteLocale) {
        return true;
      }
      sessionStorage.setItem(CLE_SESSION_ACTIVE, '1');
      localStorage.removeItem(CLE_CLOSED_AT);
    }

    return false;
  } catch (e) {
    return true;
  }
}