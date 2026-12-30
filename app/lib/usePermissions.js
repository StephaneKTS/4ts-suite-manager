'use client';

import { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/lib/supabase';

const CLES_USER_STORAGE = [
  'utilisateur_connecte',
  'user_session',
  '4ts_user',
  'utilisateur',
];

const ROLES_PLEIN_ACCES = new Set([
  'ADMINISTRATEUR',
  'ADMIN',
  'SUPER_ADMIN',
  'SUPERADMIN',
  'DIRECTEUR',
]);

const EQUIVALENTS_MODULES = {
  articles: 'articles_stock',
  stock: 'articles_stock',
  articles_stock: 'articles_stock',
  tarifs_caisses: 'tarifs_articles_caisses',
  tarifs_articles_caisses: 'tarifs_articles_caisses',
  depots: 'depots_stock',
  depots_stock: 'depots_stock',
  emplacements: 'emplacements_stock',
  emplacements_stock: 'emplacements_stock',
  familles: 'familles_articles',
  familles_articles: 'familles_articles',
  mouvements: 'mouvements_stock',
  mouvements_stock: 'mouvements_stock',
  production: 'gestion_production',
  gestion_production: 'gestion_production',
  fiches_production: 'gestion_production',
  production_articles: 'gestion_production',
  caisse: 'caisse',
  caisses: 'caisse',
  ventes: 'caisse',
  ventes_historiques: 'caisse',
  clients: 'clients',
  categories_clients: 'categories_clients',
  fournisseurs: 'fournisseurs',
  approvisionnements: 'approvisionnements',
  commandes_livraison: 'commandes_livraison',
  commandes_livraison_en_tete: 'commandes_livraison',
  grille_tarifaire: 'grille_tarifaire',
  grille_tarifaire_livraison: 'grille_tarifaire',
  challenges_commerciaux: 'challenges_commerciaux',
  plan_comptable: 'plan_comptable',
  journal: 'plan_comptable',
  roles: 'roles_utilisateurs',
  utilisateurs: 'roles_utilisateurs',
  roles_utilisateurs: 'roles_utilisateurs',
  gestion_tables: 'gestion_tables',
  saisie_pv: 'electorat_saisie_pv',
  scan_pv: 'electorat_saisie_pv',
  saisie_terrain_scan_pv: 'electorat_saisie_pv',
  electorat_saisie_pv: 'electorat_saisie_pv',
  bureaux_vote: 'electorat_bureaux_vote',
  electorat_bureaux_vote: 'electorat_bureaux_vote',
  cartographie: 'electorat_cartographie',
  electorat_cartographie: 'electorat_cartographie',
};

const parserJsonSafe = (valeur, fallback = null) => {
  if (!valeur) return fallback;
  if (typeof valeur === 'object') return valeur;
  if (typeof valeur === 'string') {
    try {
      return JSON.parse(valeur);
    } catch {
      return fallback;
    }
  }
  return fallback;
};

const lireLicenceExpireeLocale = () => {
  if (typeof window === 'undefined') return false;
  try {
    const flag =
      localStorage.getItem('licence_expiree') || localStorage.getItem('4ts_licence_expiree');
    return flag === 'true' || flag === '1';
  } catch {
    return false;
  }
};

const lireSessionPartenaireLocal = (entrepriseId) => {
  if (typeof window === 'undefined') return null;
  const parsed = parserJsonSafe(localStorage.getItem('partenaire_livraison_session'), null);
  if (!parsed?.id_fournisseur) return null;
  if (
    entrepriseId &&
    parsed.id_entreprise &&
    String(parsed.id_entreprise) !== String(entrepriseId)
  ) {
    return null;
  }
  return parsed;
};

const lireMatricePartenaireLocale = (entrepriseId) => {
  if (typeof window === 'undefined') return null;
  const session = lireSessionPartenaireLocal(entrepriseId);
  const directe = parserJsonSafe(localStorage.getItem('partenaire_livraison_matrice'), null);
  return directe || session?.matrice || session?.matrices || session?.permissions || null;
};

const normaliserMatricePartenaire = (rowsOrObj) => {
  const source = Array.isArray(rowsOrObj) ? rowsOrObj[0] : rowsOrObj;
  const m = parserJsonSafe(source, null);
  if (!m || typeof m !== 'object') return null;

  const base = m.permissions || m.matrices || m;
  if (
    base &&
    typeof base === 'object' &&
    !Array.isArray(base) &&
    base.fournisseurs &&
    typeof base.fournisseurs === 'object'
  ) {
    return {
      fournisseurs: { lecture: true, creation: false, modification: false, suppression: false },
      ...base,
    };
  }

  const peutVoirStock = Boolean(
    m.voir_stocks ?? m.voir_liste_articles ?? m.voir_rapports_stock ?? false
  );
  const peutVoirLivraison = Boolean(
    m.voir_livraisons ?? m.voir_rapports_livraison ?? m.creer_commande_livraison ?? false
  );
  const peutVoirAppro = Boolean(m.voir_approvisionnements ?? false);
  const peutVoirAchats = Boolean(m.voir_achats ?? false);
  const peutCreerCmd = Boolean(m.creer_commande_livraison ?? false);
  const peutModifierCmd = Boolean(
    m.modifier_statut_commande ?? m.assigner_livreur ?? m.cloturer_livraison ?? false
  );

  return {
    fournisseurs: { lecture: true, creation: false, modification: false, suppression: false },
    articles: { lecture: peutVoirStock, creation: false, modification: false, suppression: false },
    articles_stock: { lecture: peutVoirStock, creation: false, modification: false, suppression: false },
    depots_stock: { lecture: peutVoirStock, creation: false, modification: false, suppression: false },
    mouvements_stock: { lecture: peutVoirStock, creation: false, modification: false, suppression: false },
    commandes_livraison: {
      lecture: peutVoirLivraison,
      creation: peutCreerCmd,
      modification: peutModifierCmd,
      suppression: false,
    },
    approvisionnements: {
      lecture: peutVoirAppro,
      creation: peutVoirAppro,
      modification: false,
      suppression: false,
    },
    achats: { lecture: peutVoirAchats, creation: false, modification: false, suppression: false },
  };
};

const lireUtilisateurConnecteLocal = () => {
  if (typeof window === 'undefined') return null;
  for (const cle of CLES_USER_STORAGE) {
    const parsed = parserJsonSafe(localStorage.getItem(cle), null);
    if (parsed && typeof parsed === 'object') return parsed;
  }
  return null;
};

const estRoleAdmin = (user) => {
  if (!user || typeof user !== 'object') return false;
  const role = String(user.nom_role || user.role || '').trim().toUpperCase();
  if (ROLES_PLEIN_ACCES.has(role)) return true;
  const perms = parserJsonSafe(user.permissions, null);
  return Boolean(perms?._plein_acces === true || user._plein_acces === true);
};

const normaliserObjetPerm = (perm) => {
  if (typeof perm === 'boolean') {
    return { lecture: perm, creation: perm, modification: perm, suppression: perm };
  }
  if (perm && typeof perm === 'object') {
    const lecture = Boolean(perm.lecture ?? perm.voir ?? perm.acces ?? perm.read ?? false);
    return {
      ...perm,
      lecture,
      creation: Boolean(perm.creation ?? perm.ajouter ?? perm.create ?? false),
      modification: Boolean(perm.modification ?? perm.modifier ?? perm.update ?? false),
      suppression: Boolean(perm.suppression ?? perm.supprimer ?? perm.delete ?? false),
    };
  }
  return { lecture: false, creation: false, modification: false, suppression: false };
};

const lirePermissionsInitiales = (utilisateurConnecte, emailConnecte, entrepriseId) => {
  if (typeof window === 'undefined') return { _aucun_acces: true };

  const partenaire = lireSessionPartenaireLocal(entrepriseId);
  if (partenaire?.id_fournisseur) {
    const matriceLocale = normaliserMatricePartenaire(lireMatricePartenaireLocale(entrepriseId));
    if (matriceLocale) return matriceLocale;
  }

  const userLocal = lireUtilisateurConnecteLocal();
  const emailEffectif = String(
    emailConnecte || userLocal?.email || localStorage.getItem('emailConnecte') || ''
  )
    .trim()
    .toLowerCase();

  if (emailEffectif === 'stephs7352@gmail.com' || estRoleAdmin(userLocal)) {
    return { _plein_acces: true };
  }

  const sessionPerms = parserJsonSafe(localStorage.getItem('permissions_utilisateur'), null);
  if (sessionPerms && typeof sessionPerms === 'object' && Object.keys(sessionPerms).length > 0) {
    return sessionPerms;
  }

  const userPerms = parserJsonSafe(userLocal?.permissions, null);
  if (userPerms && typeof userPerms === 'object' && Object.keys(userPerms).length > 0) {
    return userPerms;
  }
  if (partenaire?.id_fournisseur) {
    return {
      fournisseurs: { lecture: true, creation: false, modification: false, suppression: false },
    };
  }
  return { _aucun_acces: true };
};

const extraireListeIds = (record, champListe, champDefaut, champSec) => {
  const raw = record?.[champListe];
  if (Array.isArray(raw)) return raw.map(String).filter(Boolean);
  const parsed = parserJsonSafe(raw, null);
  if (Array.isArray(parsed)) return parsed.map(String).filter(Boolean);
  const unique = record?.[champDefaut] || record?.[champSec];
  return unique ? [String(unique)] : [];
};

export function usePermissions(entrepriseId, utilisateurConnecte, emailConnecte, moduleCourant) {
  const [permissionsUser, setPermissionsUser] = useState(() =>
    lirePermissionsInitiales(utilisateurConnecte, emailConnecte, entrepriseId)
  );
  const [chargementPermissions, setChargementPermissions] = useState(true);
  const [estLicenceExpiree, setEstLicenceExpiree] = useState(() => lireLicenceExpireeLocale());

  const [caissesAutorisees, setCaissesAutorisees] = useState(() =>
    extraireListeIds(lireUtilisateurConnecteLocal(), 'caisses_autorisees', 'id_caisse_defaut', 'id_caisse')
  );
  const [depotsAutorises, setDepotsAutorises] = useState(() =>
    extraireListeIds(lireUtilisateurConnecteLocal(), 'depots_autorises', 'id_depot_defaut', 'id_depot')
  );

  const rafraichirPermissionsLive = useCallback(async () => {
    if (typeof window === 'undefined') return;
    setEstLicenceExpiree(lireLicenceExpireeLocale());

    const partenaire = lireSessionPartenaireLocal(entrepriseId);
    if (partenaire?.id_fournisseur && String(moduleCourant || '').toUpperCase() === 'LIVRAISON') {
      setChargementPermissions(true);
      try {
        let query = supabase
          .from('partenaire_livraison_matrices')
          .select('*')
          .eq('id_fournisseur', partenaire.id_fournisseur);

        const entPart = entrepriseId || partenaire.id_entreprise;
        if (entPart) {
          query = query.eq('id_entreprise', entPart);
        }

        const { data: rows, error } = await query;
        const matrice =
          !error && Array.isArray(rows) && rows.length > 0
            ? normaliserMatricePartenaire(rows)
            : normaliserMatricePartenaire(partenaire.matrices || partenaire.permissions || null) || {
                fournisseurs: { lecture: true, creation: false, modification: false, suppression: false },
              };

        setPermissionsUser(matrice);
        try {
          localStorage.setItem('permissions_utilisateur', JSON.stringify(matrice));
        } catch {}
      } catch (err) {
        console.error('Erreur chargement matrice partenaire:', err);
      } finally {
        setChargementPermissions(false);
      }
      return;
    }

    const userLocal = lireUtilisateurConnecteLocal();
    const emailCible = String(
      emailConnecte || userLocal?.email || localStorage.getItem('emailConnecte') || ''
    ).trim();
    const nomCible = String(
      utilisateurConnecte ||
        userLocal?.nom_complet ||
        userLocal?.nom ||
        localStorage.getItem('utilisateurConnecte') ||
        ''
    ).trim();
    const entrepriseCible = String(
      entrepriseId || userLocal?.id_entreprise || localStorage.getItem('entreprise_id') || ''
    ).trim();

    if (!emailCible && !nomCible) {
      setChargementPermissions(false);
      return;
    }

    if (emailCible.toLowerCase() === 'stephs7352@gmail.com') {
      const pleinAcces = { _plein_acces: true };
      setPermissionsUser(pleinAcces);
      setChargementPermissions(false);
      try {
        localStorage.setItem('permissions_utilisateur', JSON.stringify(pleinAcces));
      } catch {}
      return;
    }

    setChargementPermissions(true);
    try {
      let query = supabase.from('utilisateurs').select('*');

      if (entrepriseCible) {
        query = query.eq('id_entreprise', entrepriseCible);
      }

      const filtresOr = [];
      if (emailCible) filtresOr.push(`email.ilike.${emailCible}`);
      if (nomCible) filtresOr.push(`nom_complet.ilike.${nomCible}`);

      if (filtresOr.length > 0) {
        query = query.or(filtresOr.join(','));
      }

      const { data: userRecord, error } = await query.limit(1).maybeSingle();
      if (error || !userRecord) {
        setChargementPermissions(false);
        return;
      }

      let permsFinales = parserJsonSafe(userRecord.permissions, null);
      const roleNomDirect = String(userRecord.nom_role || userRecord.role || '')
        .trim()
        .toUpperCase();

      if (ROLES_PLEIN_ACCES.has(roleNomDirect) || permsFinales?._plein_acces === true) {
        permsFinales = { _plein_acces: true };
      } else if ((!permsFinales || Object.keys(permsFinales).length === 0) && userRecord.id_role) {
        const { data: roleData } = await supabase
          .from('roles')
          .select('permissions, nom_role')
          .eq('id', userRecord.id_role)
          .maybeSingle();

        if (roleData) {
          const rolePerms = parserJsonSafe(roleData.permissions, null);
          const nomRoleUpper = String(roleData.nom_role || '').trim().toUpperCase();
          permsFinales =
            ROLES_PLEIN_ACCES.has(nomRoleUpper) || rolePerms?._plein_acces === true
              ? { _plein_acces: true }
              : rolePerms || { _aucun_acces: true };
        }
      }

      const caissesIds = extraireListeIds(
        userRecord,
        'caisses_autorisees',
        'id_caisse_defaut',
        'id_caisse'
      );
      const depotsIds = extraireListeIds(
        userRecord,
        'depots_autorises',
        'id_depot_defaut',
        'id_depot'
      );

      setCaissesAutorisees(caissesIds);
      setDepotsAutorises(depotsIds);

      const permsFallback = lirePermissionsInitiales(utilisateurConnecte, emailConnecte, entrepriseId);
      const permsAStocker =
        permsFinales && Object.keys(permsFinales).length > 0 ? permsFinales : permsFallback;
      setPermissionsUser(permsAStocker);

      try {
        localStorage.setItem('permissions_utilisateur', JSON.stringify(permsAStocker));
        localStorage.setItem(
          'utilisateur_connecte',
          JSON.stringify({
            ...(userLocal || {}),
            ...userRecord,
            permissions: permsAStocker,
            caisses_autorisees: caissesIds,
            depots_autorises: depotsIds,
          })
        );
      } catch {}
    } catch (err) {
      console.error('Erreur rafraîchissement permissions live:', err);
    } finally {
      setChargementPermissions(false);
    }
  }, [entrepriseId, utilisateurConnecte, emailConnecte, moduleCourant]);

  useEffect(() => {
    setEstLicenceExpiree(lireLicenceExpireeLocale());
    setPermissionsUser(lirePermissionsInitiales(utilisateurConnecte, emailConnecte, entrepriseId));
    rafraichirPermissionsLive();
  }, [entrepriseId, utilisateurConnecte, emailConnecte, moduleCourant, rafraichirPermissionsLive]);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handlePersonnelUpdated = (event) => {
      const detail = event?.detail;
      if (
        detail?.entrepriseId &&
        entrepriseId &&
        String(detail.entrepriseId) !== String(entrepriseId)
      ) {
        return;
      }
      rafraichirPermissionsLive();
    };

    const handleStorageChange = (e) => {
      if (!e.key) return;
      if (e.key === 'licence_expiree' || e.key === '4ts_licence_expiree') {
        setEstLicenceExpiree(lireLicenceExpireeLocale());
        return;
      }
      if (
        CLES_USER_STORAGE.includes(e.key) ||
        e.key === 'permissions_utilisateur' ||
        e.key === 'partenaire_livraison_session' ||
        e.key.startsWith('4ts_personnel_sync_')
      ) {
        rafraichirPermissionsLive();
      }
    };

    let bc = null;
    try {
      if (typeof BroadcastChannel !== 'undefined' && entrepriseId) {
        bc = new BroadcastChannel(`4ts_personnel_channel_${entrepriseId}`);
        bc.onmessage = () => rafraichirPermissionsLive();
      }
    } catch {}

    window.addEventListener('4ts_personnel_updated', handlePersonnelUpdated);
    window.addEventListener('storage', handleStorageChange);

    return () => {
      window.removeEventListener('4ts_personnel_updated', handlePersonnelUpdated);
      window.removeEventListener('storage', handleStorageChange);
      if (bc) {
        try {
          bc.close();
        } catch {}
      }
    };
  }, [entrepriseId, rafraichirPermissionsLive]);

  const trouverPermissionModule = (perms, moduleId) => {
    const objPerms = parserJsonSafe(perms, null);
    if (!objPerms) return normaliserObjetPerm(null);
    if (objPerms._plein_acces) return normaliserObjetPerm(true);
    if (objPerms._aucun_acces) return normaliserObjetPerm(false);

    const cleNettoyee = String(moduleId || '').toLowerCase().trim();
    if (objPerms[moduleId]) return normaliserObjetPerm(objPerms[moduleId]);
    if (objPerms[cleNettoyee]) return normaliserObjetPerm(objPerms[cleNettoyee]);

    const cleMappe = EQUIVALENTS_MODULES[cleNettoyee] || cleNettoyee;
    if (objPerms[cleMappe]) return normaliserObjetPerm(objPerms[cleMappe]);

    const cleNormalisee = cleMappe.replace(/[-_\s]/g, '');
    const cleTrouvee = Object.keys(objPerms).find(
      (k) => k.toLowerCase().replace(/[-_\s]/g, '') === cleNormalisee
    );

    return cleTrouvee ? normaliserObjetPerm(objPerms[cleTrouvee]) : normaliserObjetPerm(null);
  };

  const verifierPermission = (moduleId, estSuperAdmin = false) =>
    estSuperAdmin ? true : trouverPermissionModule(permissionsUser, moduleId).lecture === true;

  const verifierCreation = (moduleId, estSuperAdmin = false) => {
    if (estLicenceExpiree) return false;
    return estSuperAdmin
      ? true
      : trouverPermissionModule(permissionsUser, moduleId).creation === true;
  };

  const verifierModification = (moduleId, estSuperAdmin = false) => {
    if (estLicenceExpiree) return false;
    return estSuperAdmin
      ? true
      : trouverPermissionModule(permissionsUser, moduleId).modification === true;
  };

  const verifierSuppression = (moduleId, estSuperAdmin = false) => {
    if (estLicenceExpiree) return false;
    return estSuperAdmin
      ? true
      : trouverPermissionModule(permissionsUser, moduleId).suppression === true;
  };

  const verifierCaisseAutorisee = (caisseId, estSuperAdmin = false) => {
    if (estSuperAdmin || permissionsUser?._plein_acces) return true;
    if (!caisseId) return true;
    if (!Array.isArray(caissesAutorisees) || caissesAutorisees.length === 0) return true;
    return caissesAutorisees.includes(String(caisseId));
  };

  const verifierDepotAutorise = (depotId, estSuperAdmin = false) => {
    if (estSuperAdmin || permissionsUser?._plein_acces) return true;
    if (!depotId) return true;
    if (!Array.isArray(depotsAutorises) || depotsAutorises.length === 0) return true;
    return depotsAutorises.includes(String(depotId));
  };

  return {
    permissionsUser,
    caissesAutorisees,
    depotsAutorises,
    chargementPermissions,
    estLicenceExpiree,
    estLectureSeuleLicence: estLicenceExpiree,
    verifierPermission,
    verifierCreation,
    verifierModification,
    verifierSuppression,
    verifierCaisseAutorisee,
    verifierDepotAutorise,
    rafraichirPermissionsLive,
  };
}