'use client';

import { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/lib/supabase';

const lireUtilisateurConnecteLocal = () => {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem('utilisateur_connecte');
    return raw ? JSON.parse(raw) : null;
  } catch (e) {
    return null;
  }
};

const lirePermissionsInitiales = (utilisateurConnecte, emailConnecte) => {
  if (typeof window === 'undefined') return { _aucun_acces: true };

  const userLocal = lireUtilisateurConnecteLocal();
  const emailEffectif = String(
    emailConnecte || userLocal?.email || localStorage.getItem('emailConnecte') || ''
  )
    .trim()
    .toLowerCase();

  if (emailEffectif === 'stephs7352@gmail.com') {
    return { _plein_acces: true };
  }

  try {
    const sessionPerms = localStorage.getItem('permissions_utilisateur');
    if (sessionPerms) {
      const parsed = JSON.parse(sessionPerms);
      if (parsed && typeof parsed === 'object' && Object.keys(parsed).length > 0) {
        return parsed;
      }
    }
  } catch (e) {}

  if (
    userLocal?.permissions &&
    typeof userLocal.permissions === 'object' &&
    Object.keys(userLocal.permissions).length > 0
  ) {
    return userLocal.permissions;
  }

  return { _aucun_acces: true };
};

export function usePermissions(entrepriseId, utilisateurConnecte, emailConnecte, moduleCourant) {
  const [permissionsUser, setPermissionsUser] = useState(() =>
    lirePermissionsInitiales(utilisateurConnecte, emailConnecte)
  );
  const [caissesAutorisees, setCaissesAutorisees] = useState(() => {
    const userLocal = lireUtilisateurConnecteLocal();
    const raw = userLocal?.caisses_autorisees;
    if (Array.isArray(raw)) return raw.map(String).filter(Boolean);
    return userLocal?.id_caisse_defaut || userLocal?.id_caisse
      ? [String(userLocal.id_caisse_defaut || userLocal.id_caisse)]
      : [];
  });
  const [depotsAutorises, setDepotsAutorises] = useState(() => {
    const userLocal = lireUtilisateurConnecteLocal();
    const raw = userLocal?.depots_autorises;
    if (Array.isArray(raw)) return raw.map(String).filter(Boolean);
    return userLocal?.id_depot_defaut || userLocal?.id_depot
      ? [String(userLocal.id_depot_defaut || userLocal.id_depot)]
      : [];
  });

  const rafraichirPermissionsLive = useCallback(async () => {
    if (typeof window === 'undefined') return;

    const userLocal = lireUtilisateurConnecteLocal();
    const emailCible = String(
      emailConnecte || userLocal?.email || localStorage.getItem('emailConnecte') || ''
    ).trim();
    const nomCible = String(
      utilisateurConnecte ||
        userLocal?.nom_complet ||
        localStorage.getItem('utilisateurConnecte') ||
        ''
    ).trim();
    const entrepriseCible = String(
      entrepriseId || userLocal?.id_entreprise || localStorage.getItem('entreprise_id') || ''
    ).trim();

    if (!emailCible && !nomCible) return;

    if (emailCible.toLowerCase() === 'stephs7352@gmail.com') {
      const pleinAcces = { _plein_acces: true };
      setPermissionsUser(pleinAcces);
      try {
        localStorage.setItem('permissions_utilisateur', JSON.stringify(pleinAcces));
      } catch (e) {}
      return;
    }

    try {
      let query = supabase
        .from('utilisateurs')
        .select('*');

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
      if (error || !userRecord) return;

      let permsFinales = userRecord.permissions;
      const roleNomDirect = String(userRecord.nom_role || '')
        .trim()
        .toUpperCase();

      if (roleNomDirect === 'ADMINISTRATEUR') {
        permsFinales = { _plein_acces: true };
      } else if ((!permsFinales || Object.keys(permsFinales).length === 0) && userRecord.id_role) {
        const { data: roleData } = await supabase
          .from('roles')
          .select('permissions, nom_role')
          .eq('id', userRecord.id_role)
          .maybeSingle();

        if (roleData) {
          const nomRoleUpper = String(roleData.nom_role || '')
            .trim()
            .toUpperCase();
          permsFinales =
            nomRoleUpper === 'ADMINISTRATEUR' || roleData.permissions?._plein_acces === true
              ? { _plein_acces: true }
              : roleData.permissions || { _aucun_acces: true };
        }
      }

      const caissesIds = Array.isArray(userRecord.caisses_autorisees)
        ? userRecord.caisses_autorisees.map(String).filter(Boolean)
        : userRecord.id_caisse_defaut || userRecord.id_caisse
          ? [String(userRecord.id_caisse_defaut || userRecord.id_caisse)]
          : [];

      const depotsIds = Array.isArray(userRecord.depots_autorises)
        ? userRecord.depots_autorises.map(String).filter(Boolean)
        : userRecord.id_depot_defaut || userRecord.id_depot
          ? [String(userRecord.id_depot_defaut || userRecord.id_depot)]
          : [];

      setCaissesAutorisees(caissesIds);
      setDepotsAutorises(depotsIds);

      if (permsFinales) {
        setPermissionsUser(permsFinales);
        try {
          localStorage.setItem('permissions_utilisateur', JSON.stringify(permsFinales));
        } catch (e) {}
      }

      try {
        localStorage.setItem(
          'utilisateur_connecte',
          JSON.stringify({
            ...(userLocal || {}),
            ...userRecord,
            permissions: permsFinales || permissionsUser,
            caisses_autorisees: caissesIds,
            depots_autorises: depotsIds,
          })
        );
      } catch (e) {}
    } catch (err) {
      console.error('Erreur rafraîchissement permissions live:', err);
    }
  }, [entrepriseId, utilisateurConnecte, emailConnecte, moduleCourant]);

  useEffect(() => {
    setPermissionsUser(lirePermissionsInitiales(utilisateurConnecte, emailConnecte));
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
      if (
        e.key === 'permissions_utilisateur' ||
        e.key === 'utilisateur_connecte' ||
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
    } catch (e) {}

    window.addEventListener('4ts_personnel_updated', handlePersonnelUpdated);
    window.addEventListener('storage', handleStorageChange);

    return () => {
      window.removeEventListener('4ts_personnel_updated', handlePersonnelUpdated);
      window.removeEventListener('storage', handleStorageChange);
      if (bc) {
        try {
          bc.close();
        } catch (e) {}
      }
    };
  }, [entrepriseId, rafraichirPermissionsLive]);

  const trouverPermissionModule = (perms, moduleId) => {
    if (!perms) return { lecture: false, creation: false, modification: false, suppression: false };
    if (perms._plein_acces) {
      return { lecture: true, creation: true, modification: true, suppression: true };
    }
    if (perms._aucun_acces) {
      return { lecture: false, creation: false, modification: false, suppression: false };
    }
    if (perms[moduleId]) return perms[moduleId];

    const equivalents = {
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
      caisse: 'caisse',
      caisses: 'caisses',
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
    };

    const cleNettoyee = String(moduleId || '')
      .toLowerCase()
      .trim();
    const cleMappe = equivalents[cleNettoyee] || cleNettoyee;

    if (perms[cleMappe]) return perms[cleMappe];

    const cleNormalisee = cleMappe.replace(/[-_\s]/g, '');
    const cleTrouvee = Object.keys(perms).find(
      (k) => k.toLowerCase().replace(/[-_\s]/g, '') === cleNormalisee
    );

    return cleTrouvee
      ? perms[cleTrouvee]
      : { lecture: false, creation: false, modification: false, suppression: false };
  };

  const verifierPermission = (moduleId, estSuperAdmin = false) => {
    if (estSuperAdmin) return true;
    if (!permissionsUser) return false;
    const permModule = trouverPermissionModule(permissionsUser, moduleId);
    return permModule ? permModule.lecture === true : false;
  };

  const verifierCreation = (moduleId, estSuperAdmin = false) => {
    if (estSuperAdmin) return true;
    if (!permissionsUser) return false;
    const permModule = trouverPermissionModule(permissionsUser, moduleId);
    return permModule ? permModule.creation === true : false;
  };

  const verifierModification = (moduleId, estSuperAdmin = false) => {
    if (estSuperAdmin) return true;
    if (!permissionsUser) return false;
    const permModule = trouverPermissionModule(permissionsUser, moduleId);
    return permModule ? permModule.modification === true : false;
  };

  const verifierSuppression = (moduleId, estSuperAdmin = false) => {
    if (estSuperAdmin) return true;
    if (!permissionsUser) return false;
    const permModule = trouverPermissionModule(permissionsUser, moduleId);
    return permModule ? permModule.suppression === true : false;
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
    chargementPermissions: false,
    verifierPermission,
    verifierCreation,
    verifierModification,
    verifierSuppression,
    verifierCaisseAutorisee,
    verifierDepotAutorise,
    rafraichirPermissionsLive,
  };
}