'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import { supabase } from '@/lib/supabase';
import { usePermissions } from '@/lib/usePermissions';
import { localSync } from '../../lib/localSync';

const FUSEAU_HORAIRE = 'Africa/Douala';

const obtenirDateLocaleIso = (dateInput = new Date()) => {
  try {
    const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
    if (isNaN(d.getTime())) return new Date().toLocaleDateString('en-CA', { timeZone: FUSEAU_HORAIRE });
    return d.toLocaleDateString('en-CA', { timeZone: FUSEAU_HORAIRE });
  } catch (e) {
    return new Date().toISOString().split('T')[0];
  }
};

const obtenirDateHeureImpressionFr = () => {
  try {
    const now = new Date();
    const dateFr = now.toLocaleDateString('fr-FR', {
      timeZone: FUSEAU_HORAIRE,
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
    const heureFr = now.toLocaleTimeString('fr-FR', {
      timeZone: FUSEAU_HORAIRE,
      hour: '2-digit',
      minute: '2-digit',
    });
    return `${dateFr} à ${heureFr}`;
  } catch (e) {
    return formaterDateAffichage(obtenirDateLocaleIso());
  }
};

const normaliserDateIso = (rawDate) => {
  if (!rawDate) return '';
  const str = String(rawDate).split('T')[0].trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(str)) {
    const [jj, mm, aaaa] = str.split('/');
    return `${aaaa}-${mm}-${jj}`;
  }
  return str;
};

const formaterDateAffichage = (dateStr) => {
  const iso = normaliserDateIso(dateStr);
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return dateStr || '-';
  const [aaaa, mm, jj] = iso.split('-');
  return `${jj}/${mm}/${aaaa}`;
};

const echapperHtml = (val) =>
  String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const GRILLE_DEFAUT_LIVREUR = [
  { id: 'palier-1', min: 5000, max: 7500, salaire_journalier: 1500 },
  { id: 'palier-2', min: 8000, max: 9500, salaire_journalier: 2500 },
];

// Prime exceptionnelle basée UNIQUEMENT sur le cumul global des frais de livraison réalisé
const PRIMES_EXCEPTIONNELLES_DEFAUT = [
  { id: 'prime-exc-1', cumul_min: 336000, cumul_max: 479999, prime: 25000 },
  { id: 'prime-exc-2', cumul_min: 480000, cumul_max: '', prime: 35000 },
];

const ROLES_PAR_MODULE_DEFAUT = {
  LIVRAISON: ['LIVREUR', 'CHAUFFEUR MOTO', 'CHAUFFEUR TAXI', 'SUPERVISEUR', 'DIRECTEUR', 'ADMINISTRATEUR'],
  BOUTIQUE: ['VENDEUR', 'CAISSIER', 'GESTIONNAIRE', 'SUPERVISEUR', 'ADMINISTRATEUR'],
  LOGISTIQUE: ['GESTIONNAIRE', 'LIVREUR', 'SUPERVISEUR', 'ADMINISTRATEUR'],
  TONTINE: ['PRESIDENT', 'TRESORIER', 'SECRETAIRE', 'ADHERENT', 'ADMINISTRATEUR'],
  ELECTORAT: ['SCRUTATEUR', 'SUPERVISEUR', 'ADMINISTRATEUR'],
};

const PERMISSIONS_VIDES = {
  lecture: false,
  creation: false,
  modification: false,
  suppression: false,
};

const PERMISSIONS_ADMIN = {
  lecture: true,
  creation: true,
  modification: true,
  suppression: true,
};

const normaliserTexteRole = (val) =>
  String(val || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, ' ');

const estRoleAdmin = (roleNorm, permsObj) =>
  [
    'ADMINISTRATEUR',
    'ADMIN',
    'SUPER_ADMIN',
    'SUPER ADMINISTRATEUR',
    'SUPER_ADMINISTRATEUR',
    'DIRECTEUR GENERAL',
    'DIRECTEUR GÉNÉRAL',
  ].includes(roleNorm) || Boolean(permsObj?._plein_acces);

const normaliserCodeModule = (val) =>
  String(val || '')
    .trim()
    .toUpperCase()
    .replace('ESPACE_', '');

const lireObjetUserLocalStorage = () => {
  if (typeof window === 'undefined') return null;
  const raw =
    localStorage.getItem('utilisateur_connecte') || localStorage.getItem('utilisateurConnecte');
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : { nom_complet: String(raw) };
  } catch (e) {
    return { nom_complet: String(raw) };
  }
};

const lireSessionUtilisateurLocale = () => {
  if (typeof window === 'undefined') {
    return { nom: '', email: '', userObj: null };
  }
  const userObj = lireObjetUserLocalStorage();
  const emailRaw =
    localStorage.getItem('emailConnecte') ||
    localStorage.getItem('email_connecte') ||
    userObj?.email ||
    '';
  const nomRaw =
    userObj?.nom_complet ||
    userObj?.nom ||
    userObj?.name ||
    localStorage.getItem('nomConnecte') ||
    localStorage.getItem('nom_connecte') ||
    '';

  return {
    nom: normaliserTexteRole(nomRaw),
    email: String(emailRaw || '').trim().toLowerCase(),
    userObj,
  };
};

const resoudreEntrepriseIdActif = (propEntrepriseId) => {
  if (propEntrepriseId && String(propEntrepriseId).trim() !== '') {
    return String(propEntrepriseId).trim();
  }
  if (typeof window !== 'undefined') {
    const directLs =
      localStorage.getItem('entreprise_id') ||
      localStorage.getItem('entrepriseId') ||
      localStorage.getItem('id_entreprise');
    if (directLs && String(directLs).trim() !== '') {
      return String(directLs).trim();
    }
    const userObj = lireObjetUserLocalStorage();
    const fromUser = userObj?.id_entreprise || userObj?.entreprise_id || userObj?.entrepriseId;
    if (fromUser && String(fromUser).trim() !== '') {
      return String(fromUser).trim();
    }
  }
  return '4TS-TEST';
};

const resoudreNomEntrepriseInitial = (entrepriseIdActif) => {
  if (typeof window !== 'undefined') {
    const directNom =
      localStorage.getItem('nom_entreprise') ||
      localStorage.getItem('entreprise_nom') ||
      localStorage.getItem('raison_sociale') ||
      localStorage.getItem('nom_societe');
    if (directNom && String(directNom).trim() !== '') {
      return String(directNom).trim();
    }
    const userObj = lireObjetUserLocalStorage();
    const fromUser =
      userObj?.nom_entreprise ||
      userObj?.entreprise_nom ||
      userObj?.raison_sociale ||
      userObj?.entreprise?.nom_entreprise ||
      userObj?.entreprise?.nom;
    if (fromUser && String(fromUser).trim() !== '') {
      return String(fromUser).trim();
    }
  }
  return entrepriseIdActif;
};

const parserObjetPermissions = (rawPerms) => {
  if (!rawPerms) return {};
  if (typeof rawPerms === 'string') {
    try {
      return JSON.parse(rawPerms) || {};
    } catch (e) {
      return {};
    }
  }
  return typeof rawPerms === 'object' ? rawPerms : {};
};

const extraireBlocPermissionChallenge = (permsMap) => {
  if (!permsMap || typeof permsMap !== 'object') return null;
  return (
    permsMap.challenges_commerciaux ||
    permsMap.challenges ||
    permsMap.commercial ||
    permsMap.CHALLENGES_COMMERCIAUX ||
    permsMap.CHALLENGES ||
    null
  );
};

export default function GestionChallengesCommerciaux({
  entrepriseId,
  autoriserCreation,
  autoriserModification,
  autoriserSuppression,
}) {
  const entrepriseIdActif = resoudreEntrepriseIdActif(entrepriseId);
  const [nomEntrepriseActif, setNomEntrepriseActif] = useState(() =>
    resoudreNomEntrepriseInitial(entrepriseIdActif)
  );

  const [sessionLocale, setSessionLocale] = useState(() => lireSessionUtilisateurLocale());

  const obtenirModuleActuel = useCallback(() => {
    if (typeof window !== 'undefined') {
      return (
        normaliserCodeModule(
          localStorage.getItem('module_actif') || localStorage.getItem('moduleActif') || 'LIVRAISON'
        ) || 'LIVRAISON'
      );
    }
    return 'LIVRAISON';
  }, []);

  const moduleActuel = obtenirModuleActuel();
  const estSuperAdmin = sessionLocale.email === 'stephs7352@gmail.com';

  const dateDuJourStr = obtenirDateLocaleIso();
  const cleCacheChallenges = `challenges_commerciaux_${entrepriseIdActif}_${moduleActuel}`;
  const cleCacheCommandesLivraison = `commandes_livraison_${entrepriseIdActif}`;
  const rolesDefautModuleActuel =
    ROLES_PAR_MODULE_DEFAUT[moduleActuel] || ['LIVREUR', 'SUPERVISEUR', 'ADMINISTRATEUR'];

  const {
    verifierPermission,
    verifierCreation,
    verifierModification,
    verifierSuppression,
  } = usePermissions(
    entrepriseIdActif,
    sessionLocale.nom,
    sessionLocale.email,
    moduleActuel
  );

  const lecHook = Boolean(verifierPermission('challenges_commerciaux', estSuperAdmin));
  const creHook =
    typeof autoriserCreation === 'boolean'
      ? autoriserCreation
      : Boolean(verifierCreation('challenges_commerciaux', estSuperAdmin));
  const modHook =
    typeof autoriserModification === 'boolean'
      ? autoriserModification
      : Boolean(verifierModification('challenges_commerciaux', estSuperAdmin));
  const supHook =
    typeof autoriserSuppression === 'boolean'
      ? autoriserSuppression
      : Boolean(verifierSuppression('challenges_commerciaux', estSuperAdmin));
  const lectureHookFinal = lecHook || creHook || modHook || supHook;

  const [challenges, setChallenges] = useState(() => {
    const cache = localSync.recupererDonneesLocales(cleCacheChallenges);
    return Array.isArray(cache) ? cache : [];
  });
  const [commandesLivraison, setCommandesLivraison] = useState(() => {
    const cacheCmds = localSync.recupererDonneesLocales(cleCacheCommandesLivraison);
    return Array.isArray(cacheCmds) ? cacheCmds : [];
  });
  const [chargementCommandesChallenge, setChargementCommandesChallenge] = useState(false);

  const [employesList, setEmployesList] = useState([]);
  const [rolesCatalog, setRolesCatalog] = useState([]);
  const [rolesList, setRolesList] = useState([]);
  const [chargement, setChargement] = useState(() => {
    const cache = localSync.recupererDonneesLocales(cleCacheChallenges);
    return !(Array.isArray(cache) && cache.length > 0);
  });

  const [modalChallengeOuverte, setModalChallengeOuverte] = useState(false);
  const [modalSimulationOuverte, setModalSimulationOuverte] = useState(false);
  const [modalListeChallengesEnCours, setModalListeChallengesEnCours] = useState(false);
  const [challengeEtatActuel, setChallengeEtatActuel] = useState(null);
  const [filtreLivreurEtat, setFiltreLivreurEtat] = useState('TOUS');

  const [challengeEnEdition, setChallengeEnEdition] = useState(null);
  const [recherche, setRecherche] = useState('');

  const [modalNotification, setModalNotification] = useState(null);
  const [modalConfirmation, setModalConfirmation] = useState(null);

  const afficherNotif = (message, type = 'info', titre = 'Notification') => {
    setModalNotification({ message, type, titre });
  };

  const [roleNom, setRoleNom] = useState(() =>
    normaliserTexteRole(sessionLocale.userObj?.nom_role || sessionLocale.userObj?.role || '')
  );

  const [permissions, setPermissions] = useState(() => ({
    lecture: lectureHookFinal || true,
    creation: creHook,
    modification: modHook,
    suppression: supHook,
  }));

  useEffect(() => {
    setPermissions((prev) => {
      const nextLecture = prev.lecture || lectureHookFinal;
      const nextCreation = prev.creation || creHook;
      const nextModification = prev.modification || modHook;
      const nextSuppression = prev.suppression || supHook;

      if (
        prev.lecture === nextLecture &&
        prev.creation === nextCreation &&
        prev.modification === nextModification &&
        prev.suppression === nextSuppression
      ) {
        return prev;
      }

      return {
        lecture: nextLecture,
        creation: nextCreation,
        modification: nextModification,
        suppression: nextSuppression,
      };
    });
  }, [lectureHookFinal, creHook, modHook, supHook]);

  const [isOnline, setIsOnline] = useState(typeof window !== 'undefined' ? navigator.onLine : true);
  const [pendingActionsCount, setPendingActionsCount] = useState(0);
  const [limiteChallenges, setLimiteChallenges] = useState(20);
  const [enTrainDeSauvegarder, setEnTrainDeSauvegarder] = useState(false);
  const [statutSelectionnePourAffichage, setStatutSelectionnePourAffichage] = useState(null);

  const [triCol, setTriCol] = useState('nom_challenge');
  const [triOrdre, setTriOrdre] = useState('asc');

  const resoudrePermissionsUtilisateur = useCallback(async () => {
    const sess = lireSessionUtilisateurLocale();
    setSessionLocale(sess);

    const permsHook = {
      lecture: lectureHookFinal,
      creation: creHook,
      modification: modHook,
      suppression: supHook,
    };

    if (typeof window === 'undefined') {
      setRoleNom('');
      setPermissions(permsHook);
      return permsHook;
    }

    if (estSuperAdmin) {
      setRoleNom('SUPER_ADMIN');
      setPermissions(PERMISSIONS_ADMIN);
      return PERMISSIONS_ADMIN;
    }

    let userObj = sess.userObj;
    let nomRoleUser = normaliserTexteRole(userObj?.nom_role || userObj?.role || '');

    if (!userObj && !sess.email && !sess.nom) {
      setRoleNom('');
      setPermissions(permsHook);
      return permsHook;
    }

    if (navigator.onLine && entrepriseIdActif) {
      try {
        const { data: usersRows, error: usersErr } = await supabase
          .from('utilisateurs')
          .select('*')
          .eq('id_entreprise', entrepriseIdActif);

        if (!usersErr && Array.isArray(usersRows) && usersRows.length > 0) {
          const matchUser =
            usersRows.find((u) => userObj?.id && String(u.id) === String(userObj.id)) ||
            usersRows.find(
              (u) => sess.email && String(u.email || '').trim().toLowerCase() === sess.email
            ) ||
            usersRows.find((u) => {
              if (!sess.nom) return false;
              const fullName = normaliserTexteRole(
                [u.nom_complet || u.nom || u.nom_employe, u.prenom].filter(Boolean).join(' ')
              );
              return fullName === sess.nom || normaliserTexteRole(u.nom_complet) === sess.nom;
            }) ||
            null;

          if (matchUser) {
            if (matchUser.statut && String(matchUser.statut).toUpperCase() !== 'ACTIF') {
              setRoleNom(normaliserTexteRole(matchUser.nom_role || matchUser.role));
              setPermissions(PERMISSIONS_VIDES);
              return PERMISSIONS_VIDES;
            }
            userObj = {
              ...(userObj || {}),
              ...matchUser,
              permissions: {
                ...parserObjetPermissions(userObj?.permissions),
                ...parserObjetPermissions(matchUser.permissions),
              },
            };
            const roleTrouve = normaliserTexteRole(matchUser.nom_role || matchUser.role);
            if (roleTrouve) nomRoleUser = roleTrouve;
          }
        }
      } catch (e) {}
    }

    const userPerms = parserObjetPermissions(userObj?.permissions);
    let rolePerms = {};
    const roleId = userObj?.id_role || userObj?.role_id;

    if (navigator.onLine && roleId) {
      try {
        const { data: roleRow } = await supabase
          .from('roles')
          .select('nom_role, role, permissions')
          .eq('id', roleId)
          .maybeSingle();

        if (roleRow) {
          const nomRoleDb = normaliserTexteRole(roleRow.nom_role || roleRow.role);
          if (nomRoleDb) nomRoleUser = nomRoleDb;
          rolePerms = parserObjetPermissions(roleRow.permissions);
        }
      } catch (e) {}
    }

    setRoleNom(nomRoleUser);

    if (estRoleAdmin(nomRoleUser, userPerms) || estRoleAdmin(nomRoleUser, rolePerms)) {
      setPermissions(PERMISSIONS_ADMIN);
      return PERMISSIONS_ADMIN;
    }

    const blocUser = extraireBlocPermissionChallenge(userPerms);
    const blocRole = extraireBlocPermissionChallenge(rolePerms);
    const blocActif = blocUser || blocRole || {};

    const creation = Boolean(blocActif.creation) || permsHook.creation;
    const modification = Boolean(blocActif.modification) || permsHook.modification;
    const suppression = Boolean(blocActif.suppression) || permsHook.suppression;
    const lecture =
      Boolean(blocActif.lecture) || permsHook.lecture || creation || modification || suppression;

    const resolues = {
      lecture,
      creation,
      modification,
      suppression,
    };

    setPermissions(resolues);
    return resolues;
  }, [entrepriseIdActif, estSuperAdmin, lectureHookFinal, creHook, modHook, supHook]);

  const synchroniserNomEntreprise = useCallback(async () => {
    const nomLocal = resoudreNomEntrepriseInitial(entrepriseIdActif);
    if (nomLocal && nomLocal !== entrepriseIdActif) {
      setNomEntrepriseActif(nomLocal);
    }
    if (!entrepriseIdActif || (typeof navigator !== 'undefined' && !navigator.onLine)) {
      return;
    }
    try {
      const { data, error } = await supabase
        .from('entreprises')
        .select('*')
        .or(`id.eq.${entrepriseIdActif},id_entreprise.eq.${entrepriseIdActif},code.eq.${entrepriseIdActif}`)
        .limit(1);

      if (!error && Array.isArray(data) && data.length > 0) {
        const ent = data[0];
        const nomTrouve =
          ent.nom_entreprise ||
          ent.nom ||
          ent.raison_sociale ||
          ent.nom_commercial ||
          ent.denomination;
        if (nomTrouve && String(nomTrouve).trim() !== '') {
          const propre = String(nomTrouve).trim();
          setNomEntrepriseActif(propre);
          if (typeof window !== 'undefined') {
            localStorage.setItem('nom_entreprise', propre);
          }
        }
      }
    } catch (e) {}
  }, [entrepriseIdActif]);

  const normaliserIntervalles = useCallback((rawTranches) => {
    let parsed = rawTranches;
    if (typeof parsed === 'string') {
      try {
        parsed = JSON.parse(parsed);
      } catch (e) {
        parsed = [];
      }
    }
    if (!Array.isArray(parsed) || parsed.length === 0) {
      return GRILLE_DEFAUT_LIVREUR.map((p, idx) => ({ ...p, id: p.id || `palier-${idx + 1}` }));
    }
    return parsed.map((p, idx) => ({
      id: p.id || `palier-${idx + 1}`,
      min: Number(p.min ?? p.borne_min ?? 0),
      max: p.max === '' || p.max === null || p.max === undefined ? '' : Number(p.max),
      salaire_journalier: Number(p.salaire_journalier ?? p.montant ?? p.commission ?? 0),
    }));
  }, []);

  const normaliserPrimesExceptionnelles = useCallback((rawPrimes) => {
    let parsed = rawPrimes;
    if (typeof parsed === 'string') {
      try {
        parsed = JSON.parse(parsed);
      } catch (e) {
        parsed = [];
      }
    }
    if (!Array.isArray(parsed)) {
      return PRIMES_EXCEPTIONNELLES_DEFAUT.map((p, idx) => ({
        ...p,
        id: p.id || `prime-exc-${idx + 1}`,
      }));
    }
    return parsed.map((p, idx) => {
      const valMin = p.cumul_min ?? p.min ?? p.borne_min ?? 0;
      const rawMax = p.cumul_max ?? p.max ?? p.borne_max;
      return {
        id: p.id || `prime-exc-${idx + 1}`,
        cumul_min: Number(valMin) || 0,
        cumul_max: rawMax === '' || rawMax === null || rawMax === undefined ? '' : Number(rawMax),
        prime: Number(p.prime ?? p.montant_prime ?? p.montant ?? 0),
      };
    });
  }, []);

  const calculerPrimeExceptionnelleGlobale = useCallback(
    (cumulGlobal, rawPrimes) => {
      const cumul = Math.max(0, Number(cumulGlobal) || 0);
      const listePrimes = normaliserPrimesExceptionnelles(rawPrimes);

      if (listePrimes.length === 0) {
        return {
          eligible: false,
          prime: 0,
          palier: null,
          libellePrime: 'Aucune prime exceptionnelle',
        };
      }

      const primesTriees = [...listePrimes].sort(
        (a, b) => (Number(b.cumul_min) || 0) - (Number(a.cumul_min) || 0)
      );

      for (let i = 0; i < primesTriees.length; i++) {
        const p = primesTriees[i];
        const borneMin = Number(p.cumul_min) || 0;
        const aBorneMax =
          p.cumul_max !== '' &&
          p.cumul_max !== null &&
          p.cumul_max !== undefined &&
          !isNaN(Number(p.cumul_max));
        const borneMax = aBorneMax ? Number(p.cumul_max) : Infinity;

        if (cumul >= borneMin && cumul <= borneMax) {
          const maxLabel = aBorneMax ? `${Number(p.cumul_max).toLocaleString('fr-FR')} F` : '∞';
          return {
            eligible: true,
            prime: Number(p.prime) || 0,
            palier: p,
            libellePrime: `Cumul ${borneMin.toLocaleString('fr-FR')} – ${maxLabel}`,
          };
        }
      }

      return {
        eligible: false,
        prime: 0,
        palier: null,
        libellePrime: 'Cumul global non éligible (0 F)',
      };
    },
    [normaliserPrimesExceptionnelles]
  );

  const calculerSalaireJournalierParGrille = useCallback(
    (fraisJour, tranches, typeCommission = 'INTERVALLES_JOUR', valeurCommission = 0) => {
      const montantJour = Math.max(0, Number(fraisJour) || 0);

      if (typeCommission === 'POURCENTAGE') {
        const taux = parseFloat(valeurCommission) || 0;
        return {
          eligible: montantJour > 0 && taux > 0,
          salaire: (montantJour * taux) / 100,
          tranche: null,
          libellePalier: `${taux}% des frais`,
        };
      }

      if (typeCommission === 'MONTANT') {
        const fixe = parseFloat(valeurCommission) || 0;
        return {
          eligible: montantJour > 0 && fixe > 0,
          salaire: fixe,
          tranche: null,
          libellePalier: `Forfait ${fixe.toLocaleString('fr-FR')} F`,
        };
      }

      const listeTranches = normaliserIntervalles(tranches);
      for (let i = 0; i < listeTranches.length; i++) {
        const tranche = listeTranches[i];
        const borneMin = Number(tranche.min) || 0;
        const aBorneMax =
          tranche.max !== '' &&
          tranche.max !== null &&
          tranche.max !== undefined &&
          !isNaN(Number(tranche.max));
        const borneMax = aBorneMax ? Number(tranche.max) : Infinity;

        if (montantJour >= borneMin && montantJour <= borneMax) {
          const maxLabel = aBorneMax ? `${Number(tranche.max).toLocaleString('fr-FR')} F` : '∞';
          return {
            eligible: true,
            salaire: Number(tranche.salaire_journalier) || 0,
            tranche,
            libellePalier: `Palier ${i + 1} (${borneMin.toLocaleString('fr-FR')} – ${maxLabel})`,
          };
        }
      }

      return {
        eligible: false,
        salaire: 0,
        tranche: null,
        libellePalier: 'Hors palier (0 F)',
      };
    },
    [normaliserIntervalles]
  );

  const extraireModulesPersonne = useCallback((personne) => {
    const mods = [];
    let mc = personne?.modules_cibles;
    if (typeof mc === 'string') {
      try {
        mc = JSON.parse(mc);
      } catch (e) {
        mc = mc ? [mc] : [];
      }
    }
    if (Array.isArray(mc)) {
      mc.forEach((m) => {
        const code = normaliserCodeModule(m);
        if (code) mods.push(code);
      });
    }
    if (personne?.module) {
      const modDirect = normaliserCodeModule(personne.module);
      if (modDirect) mods.push(modDirect);
    }
    return [...new Set(mods)];
  }, []);

  const synchroniserCommandesLivraisonTempsReel = useCallback(
    async (silencieux = true) => {
      if (!entrepriseIdActif) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;

      if (!silencieux) setChargementCommandesChallenge(true);
      try {
        const { data, error } = await supabase
          .from('commandes_livraison_en_tete')
          .select(
            'id, id_entreprise, module, numero_commande, date_commande, id_partenaire, nom_partenaire, vendeur_livreur, frais_livraison, montant_commande, statut, statut_commande, created_at'
          )
          .eq('id_entreprise', entrepriseIdActif)
          .order('date_commande', { ascending: false })
          .order('created_at', { ascending: false })
          .limit(2000);

        if (!error && Array.isArray(data)) {
          const listeFiltreeModule = data.filter(
            (c) => !c.module || normaliserCodeModule(c.module) === 'LIVRAISON'
          );
          setCommandesLivraison(listeFiltreeModule);
          localSync.sauvegarderDonneesLocales(cleCacheCommandesLivraison, listeFiltreeModule);
        }
      } catch (err) {
        console.warn('Synchronisation commandes livraison challenge :', err?.message || err);
      } finally {
        if (!silencieux) setChargementCommandesChallenge(false);
      }
    },
    [entrepriseIdActif, cleCacheCommandesLivraison]
  );

  const synchroniserPersonnelEtRolesTempsReel = useCallback(async () => {
    if (!navigator.onLine || !entrepriseIdActif) return;

    try {
      const { data: rolesData } = await supabase
        .from('roles')
        .select('*')
        .eq('id_entreprise', entrepriseIdActif);

      const tousRolesEntreprise = Array.isArray(rolesData) ? rolesData : [];
      const rolesDuModule = tousRolesEntreprise.filter(
        (r) => !r.module || normaliserCodeModule(r.module) === moduleActuel
      );
      const catalogueRoles = rolesDuModule.length > 0 ? rolesDuModule : tousRolesEntreprise;
      setRolesCatalog(catalogueRoles);

      const mapIdRoleVersNom = new Map();
      tousRolesEntreprise.forEach((r) => {
        if (r.id) {
          mapIdRoleVersNom.set(String(r.id), normaliserTexteRole(r.nom_role || r.role));
        }
      });

      const { data: usersData, error: usersErr } = await supabase
        .from('utilisateurs')
        .select('*')
        .eq('id_entreprise', entrepriseIdActif)
        .order('created_at', { ascending: true });

      if (usersErr) throw usersErr;

      const personnesCombinees = (Array.isArray(usersData) ? usersData : [])
        .filter((u) => String(u.id_entreprise || '').trim() === String(entrepriseIdActif).trim())
        .map((u) => {
          const cleRoleId = u.id_role || u.role_id;
          const roleDepuisId = cleRoleId ? mapIdRoleVersNom.get(String(cleRoleId)) : '';
          const roleDirect = normaliserTexteRole(
            u.nom_role || u.role || u.poste || u.fonction || u.type_collaborateur
          );
          const roleResolu = roleDepuisId || roleDirect;
          const listeMods = extraireModulesPersonne(u);

          return {
            ...u,
            _role_resolu: roleResolu,
            _modules_resolus: listeMods,
          };
        });

      const mapPersonnesUniques = new Map();
      personnesCombinees.forEach((p, idx) => {
        const nomCompletNorm = normaliserTexteRole(
          [p.nom_complet || p.nom || p.nom_employe, p.prenom].filter(Boolean).join(' ') ||
            `PERS_${idx}`
        );
        const cleUnique = p.id
          ? `ID_${String(p.id)}`
          : `NOM_${nomCompletNorm}__${p._role_resolu || 'SANS_ROLE'}`;

        if (!mapPersonnesUniques.has(cleUnique)) {
          mapPersonnesUniques.set(cleUnique, p);
        }
      });

      const listeFinalePersonnes = Array.from(mapPersonnesUniques.values());
      setEmployesList(listeFinalePersonnes);

      const rolesDepuisCatalog = catalogueRoles
        .map((r) => normaliserTexteRole(r.nom_role || r.role))
        .filter(Boolean);

      const rolesDepuisUsers = listeFinalePersonnes
        .filter((p) => {
          if (!Array.isArray(p._modules_resolus) || p._modules_resolus.length === 0) return true;
          return p._modules_resolus.includes(moduleActuel);
        })
        .map((p) => p._role_resolu)
        .filter(Boolean);

      const fusionRoles = [
        ...new Set([...rolesDefautModuleActuel, ...rolesDepuisCatalog, ...rolesDepuisUsers]),
      ];
      setRolesList(fusionRoles.length > 0 ? fusionRoles : rolesDefautModuleActuel);
    } catch (err) {
      console.error('Erreur synchronisation temps réel personnel/rôles :', err?.message || err);
    }
  }, [entrepriseIdActif, moduleActuel, extraireModulesPersonne, rolesDefautModuleActuel]);

  const chargerChallenges = useCallback(
    async (silencieux = false) => {
      const challengesLocaux = localSync.recupererDonneesLocales(cleCacheChallenges);
      const aCacheLocal = Array.isArray(challengesLocaux) && challengesLocaux.length > 0;
      if (aCacheLocal) {
        setChallenges(challengesLocaux);
        setChargement(false);
      } else if (!silencieux) {
        setChargement(true);
      }

      const permsResolues = await resoudrePermissionsUtilisateur();

      if (!permsResolues.lecture) {
        setChallenges([]);
        setChargement(false);
        return;
      }

      try {
        let liste = [];
        if (!navigator.onLine) {
          liste = challengesLocaux || [];
        } else {
          const { data: challengesRpc, error: rpcError } = await supabase.rpc(
            'recuperer_challenges_commerciaux',
            {
              p_entreprise_id: entrepriseIdActif,
              p_module: moduleActuel,
            }
          );

          if (rpcError) {
            const { data, error } = await supabase
              .from('challenges_commerciaux')
              .select('*')
              .eq('id_entreprise', entrepriseIdActif)
              .eq('module', moduleActuel)
              .order('created_at', { ascending: false });

            if (error) throw error;
            liste = data || [];
          } else {
            liste = challengesRpc || [];
          }
        }

        setChallenges(liste);
        localSync.sauvegarderDonneesLocales(cleCacheChallenges, liste);

        if (navigator.onLine) {
          await Promise.all([
            synchroniserNomEntreprise(),
            synchroniserPersonnelEtRolesTempsReel(),
            synchroniserCommandesLivraisonTempsReel(true),
          ]);
        } else {
          setRolesList(rolesDefautModuleActuel);
          synchroniserCommandesLivraisonTempsReel(true);
        }
      } catch (err) {
        console.error('Erreur chargement challenges :', err.message);
        if (!aCacheLocal) {
          setChallenges([]);
        }
        setRolesList(rolesDefautModuleActuel);
      } finally {
        setChargement(false);
      }
    },
    [
      resoudrePermissionsUtilisateur,
      cleCacheChallenges,
      entrepriseIdActif,
      moduleActuel,
      synchroniserNomEntreprise,
      synchroniserPersonnelEtRolesTempsReel,
      synchroniserCommandesLivraisonTempsReel,
      rolesDefautModuleActuel,
    ]
  );

  const mettreAJourCompteurFileAttente = useCallback(() => {
    try {
      const queue = JSON.parse(
        localStorage.getItem(`4ts_challenges_queue_${entrepriseIdActif}_${moduleActuel}`) || '[]'
      );
      setPendingActionsCount(queue.length);
    } catch (e) {
      setPendingActionsCount(0);
    }
  }, [entrepriseIdActif, moduleActuel]);

  const ajouterActionHorsLigne = (typeAction, payload) => {
    try {
      const queue = JSON.parse(
        localStorage.getItem(`4ts_challenges_queue_${entrepriseIdActif}_${moduleActuel}`) || '[]'
      );
      queue.push({ id: Date.now(), type: typeAction, payload, timestamp: new Date().toISOString() });
      localStorage.setItem(
        `4ts_challenges_queue_${entrepriseIdActif}_${moduleActuel}`,
        JSON.stringify(queue)
      );
      mettreAJourCompteurFileAttente();
    } catch (err) {
      console.error('Erreur mise en cache hors ligne challenges :', err);
    }
  };

  const verifierEtSynchroniserFileAttente = useCallback(async () => {
    if (!navigator.onLine) return;
    try {
      const queue = JSON.parse(
        localStorage.getItem(`4ts_challenges_queue_${entrepriseIdActif}_${moduleActuel}`) || '[]'
      );
      if (queue.length === 0) return;

      const resteQueue = [];

      for (const action of queue) {
        try {
          if (action.type === 'INSERT_CHALLENGE') {
            if (!permissions.creation) {
              resteQueue.push(action);
              continue;
            }
            const { id, ...cleanPayload } = action.payload || {};
            const { error } = await supabase.from('challenges_commerciaux').insert([cleanPayload]);
            if (error) throw error;
          } else if (action.type === 'UPDATE_CHALLENGE') {
            if (!permissions.modification) {
              resteQueue.push(action);
              continue;
            }
            const { id, ...cleanData } = action.payload.data || {};
            const { error } = await supabase
              .from('challenges_commerciaux')
              .update(cleanData)
              .eq('id', action.payload.id);
            if (error) throw error;
          } else if (action.type === 'DELETE_CHALLENGE') {
            if (!permissions.suppression) {
              resteQueue.push(action);
              continue;
            }
            const { error } = await supabase
              .from('challenges_commerciaux')
              .delete()
              .eq('id', action.payload.id);
            if (error) throw error;
          }
        } catch (err) {
          resteQueue.push(action);
        }
      }

      localStorage.setItem(
        `4ts_challenges_queue_${entrepriseIdActif}_${moduleActuel}`,
        JSON.stringify(resteQueue)
      );
      mettreAJourCompteurFileAttente();
      if (resteQueue.length === 0) {
        chargerChallenges(true);
      }
    } catch (err) {
      console.error('Erreur globale synchronisation challenges :', err);
    }
  }, [
    entrepriseIdActif,
    moduleActuel,
    permissions.creation,
    permissions.modification,
    permissions.suppression,
    mettreAJourCompteurFileAttente,
    chargerChallenges,
  ]);

  useEffect(() => {
    let estMonte = true;

    const handleOnline = () => {
      if (!estMonte) return;
      setIsOnline(true);
      verifierEtSynchroniserFileAttente();
      chargerChallenges(true);
    };
    const handleOffline = () => {
      if (!estMonte) return;
      setIsOnline(false);
    };
    const handleFocus = () => {
      if (estMonte) {
        resoudrePermissionsUtilisateur();
        synchroniserCommandesLivraisonTempsReel(true);
        if (navigator.onLine) {
          synchroniserNomEntreprise();
          synchroniserPersonnelEtRolesTempsReel();
        }
      }
    };
    const handlePersonnelSync = (event) => {
      const detail = event?.detail;
      if (
        estMonte &&
        (!detail || !detail.entrepriseId || String(detail.entrepriseId) === String(entrepriseIdActif))
      ) {
        resoudrePermissionsUtilisateur();
        if (navigator.onLine) {
          synchroniserPersonnelEtRolesTempsReel();
        }
      }
    };
    const handleCommandesSync = () => {
      if (estMonte) {
        synchroniserCommandesLivraisonTempsReel(true);
      }
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('focus', handleFocus);
    window.addEventListener('4ts_personnel_updated', handlePersonnelSync);
    window.addEventListener('4ts_commandes_livraison_updated', handleCommandesSync);

    let bc = null;
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        bc = new BroadcastChannel(`4ts_personnel_channel_${entrepriseIdActif}`);
        bc.onmessage = () => {
          if (estMonte) {
            resoudrePermissionsUtilisateur();
            if (navigator.onLine) {
              synchroniserPersonnelEtRolesTempsReel();
            }
          }
        };
      }
    } catch (e) {}

    const baseChannelPrefix = `realtime_challenges_livraison_${entrepriseIdActif}_${moduleActuel}`;
    let realtimeChannel = null;

    try {
      if (typeof supabase.getChannels === 'function') {
        supabase.getChannels().forEach((ch) => {
          if (ch?.topic && ch.topic.includes(baseChannelPrefix)) {
            supabase.removeChannel(ch);
          }
        });
      }

      const channelUniqueName = `${baseChannelPrefix}_${Math.random().toString(36).slice(2, 9)}`;
      const nouveauCanal = supabase.channel(channelUniqueName);

      nouveauCanal.on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'utilisateurs',
          filter: `id_entreprise=eq.${entrepriseIdActif}`,
        },
        () => {
          if (estMonte) {
            resoudrePermissionsUtilisateur();
            synchroniserPersonnelEtRolesTempsReel();
          }
        }
      );

      nouveauCanal.on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'roles',
          filter: `id_entreprise=eq.${entrepriseIdActif}`,
        },
        () => {
          if (estMonte) {
            resoudrePermissionsUtilisateur();
            synchroniserPersonnelEtRolesTempsReel();
          }
        }
      );

      nouveauCanal.on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'commandes_livraison_en_tete',
          filter: `id_entreprise=eq.${entrepriseIdActif}`,
        },
        () => {
          if (estMonte) synchroniserCommandesLivraisonTempsReel(true);
        }
      );

      realtimeChannel = nouveauCanal;
      nouveauCanal.subscribe((status) => {
        if (status === 'CHANNEL_ERROR') {
          console.warn('Canal Realtime indisponible pour', baseChannelPrefix);
        }
      });
    } catch (errRt) {
      console.warn('Canal Realtime non initialisé :', errRt?.message || errRt);
    }

    mettreAJourCompteurFileAttente();
    chargerChallenges(true);

    return () => {
      estMonte = false;
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('4ts_personnel_updated', handlePersonnelSync);
      window.removeEventListener('4ts_commandes_livraison_updated', handleCommandesSync);
      if (bc) {
        try {
          bc.close();
        } catch (e) {}
      }
      if (realtimeChannel) {
        try {
          supabase.removeChannel(realtimeChannel);
        } catch (e) {}
      }
    };
  }, [
    entrepriseIdActif,
    moduleActuel,
    resoudrePermissionsUtilisateur,
    chargerChallenges,
    synchroniserNomEntreprise,
    synchroniserPersonnelEtRolesTempsReel,
    synchroniserCommandesLivraisonTempsReel,
    mettreAJourCompteurFileAttente,
    verifierEtSynchroniserFileAttente,
  ]);

  const [nouveauChallenge, setNouveauChallenge] = useState({
    nom_challenge: '',
    type_commission: moduleActuel === 'LIVRAISON' ? 'INTERVALLES_JOUR' : 'POURCENTAGE',
    valeur_commission: 0,
    applique_sur: moduleActuel === 'LIVRAISON' ? 'FRAIS_DE_LIVRAISON' : 'CHIFFRE_DAIRES',
    date_debut: dateDuJourStr,
    date_fin: dateDuJourStr,
    employes_concernes: [],
    statuts_concernes:
      moduleActuel === 'LIVRAISON' ? ['LIVREUR'] : [rolesDefautModuleActuel[0] || 'COMMERCIAL'],
    intervalles_journaliers: GRILLE_DEFAUT_LIVREUR,
    primes_exceptionnelles: PRIMES_EXCEPTIONNELLES_DEFAUT,
  });

  const [periodeSimulation, setPeriodeSimulation] = useState('JOUR');
  const [nbJoursPerso, setNbJoursPerso] = useState(10);
  const [volumeCourses, setVolumeCourses] = useState(5);
  const [fraisMoyen, setFraisMoyen] = useState(1200);
  const [fraisJournalierTest, setFraisJournalierTest] = useState(6500);
  const [cumulGlobalTest, setCumulGlobalTest] = useState(336000);
  const [modeSimulation, setModeSimulation] = useState('INTERVALLES_JOUR');
  const [valeurSimFixe, setValeurSimFixe] = useState(10);
  const [intervallesSimulation, setIntervallesSimulation] = useState(GRILLE_DEFAUT_LIVREUR);
  const [primesSimulation, setPrimesSimulation] = useState(PRIMES_EXCEPTIONNELLES_DEFAUT);

  const obtenirNomEmploye = useCallback(
    (emp) =>
      emp.nom_complet ||
      emp.nom ||
      emp.nom_employe ||
      [emp.prenom, emp.nom].filter(Boolean).join(' ') ||
      'Nom non renseigné',
    []
  );

  // Challenges actifs / en cours (selon date_debut / date_fin ou statut non clôturé)
  const challengesEnCours = useMemo(() => {
    if (!permissions.lecture) return [];
    return challenges.filter((c) => {
      const statutRaw = String(c.statut || c.etat || '').trim().toUpperCase();
      if (['CLOTURE', 'CLÔTURÉ', 'ARCHIVE', 'ARCHIVÉ', 'INACTIF', 'TERMINE', 'TERMINÉ'].includes(statutRaw)) {
        return false;
      }
      const debut = normaliserDateIso(c.date_debut);
      const fin = normaliserDateIso(c.date_fin);
      if (debut && dateDuJourStr < debut) return false;
      if (fin && dateDuJourStr > fin) return false;
      return true;
    });
  }, [challenges, dateDuJourStr, permissions.lecture]);

  // --- RÉSOLUTION DES LIVREURS CIBLÉS POUR UN CHALLENGE DONNÉ ---
  const resoudreLivreursCiblesChallenge = useCallback(
    (challengeObj) => {
      if (!challengeObj) return { ids: new Set(), noms: new Set(), filtrageActif: false };

      let employesParsed = [];
      let statutsParsed = [];
      try {
        if (challengeObj.employes_concernes) {
          employesParsed =
            typeof challengeObj.employes_concernes === 'string'
              ? JSON.parse(challengeObj.employes_concernes)
              : challengeObj.employes_concernes;
        }
        if (challengeObj.statuts_concernes) {
          statutsParsed =
            typeof challengeObj.statuts_concernes === 'string'
              ? JSON.parse(challengeObj.statuts_concernes)
              : challengeObj.statuts_concernes;
        }
      } catch (e) {}

      const listeIds = Array.isArray(employesParsed) ? employesParsed.map((x) => String(x)) : [];
      const nomsCibles = new Set();

      if (listeIds.length > 0) {
        employesList.forEach((emp, idx) => {
          const empId = String(emp.id ?? `${obtenirNomEmploye(emp)}_${idx}`);
          if (listeIds.includes(empId) || (emp.id && listeIds.includes(String(emp.id)))) {
            const nomNorm = normaliserTexteRole(obtenirNomEmploye(emp));
            if (nomNorm) nomsCibles.add(nomNorm);
          }
        });
      }

      if (nomsCibles.size === 0 && Array.isArray(statutsParsed) && statutsParsed.length > 0) {
        const statutsNorm = statutsParsed.map((s) => normaliserTexteRole(s));
        employesList.forEach((emp) => {
          const roleEmp = normaliserTexteRole(
            emp._role_resolu || emp.nom_role || emp.role || emp.poste || emp.fonction
          );
          if (roleEmp && statutsNorm.includes(roleEmp)) {
            const nomNorm = normaliserTexteRole(obtenirNomEmploye(emp));
            if (nomNorm) nomsCibles.add(nomNorm);
          }
        });
      }

      return {
        noms: nomsCibles,
        filtrageActif: nomsCibles.size > 0,
      };
    },
    [employesList, obtenirNomEmploye]
  );

  // --- CALCUL INSTANTANÉ ET TEMPS RÉEL DES LIGNES + PRIMES EXCEPTIONNELLES SUR CUMUL GLOBAL ---
  const etatChallengeCalcule = useMemo(() => {
    if (!challengeEtatActuel || !permissions.lecture) {
      return {
        lignesJournalieres: [],
        lignesFiltrees: [],
        feuillesParLivreur: [],
        resumeParLivreur: [],
        resumeFiltre: [],
        livreursDisponibles: [],
        totalFraisPeriode: 0,
        totalSalairePeriode: 0,
        totalPrimesExceptionnelles: 0,
        totalGeneralPeriode: 0,
        totalCommandesPeriode: 0,
      };
    }

    const dateDebut = normaliserDateIso(challengeEtatActuel.date_debut || dateDuJourStr);
    const dateFin = normaliserDateIso(challengeEtatActuel.date_fin || dateDebut || dateDuJourStr);
    const tranches = normaliserIntervalles(challengeEtatActuel.intervalles_journaliers);
    const primesExc = normaliserPrimesExceptionnelles(challengeEtatActuel.primes_exceptionnelles);
    const typeComm = challengeEtatActuel.type_commission || 'INTERVALLES_JOUR';
    const valComm = Number(challengeEtatActuel.valeur_commission) || 0;
    const { noms: nomsCibles, filtrageActif } = resoudreLivreursCiblesChallenge(challengeEtatActuel);

    const mapJourLivreur = new Map();

    commandesLivraison.forEach((cmd) => {
      const statutNorm = String(cmd.statut || cmd.statut_commande || 'LIVRÉ')
        .trim()
        .toUpperCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');

      if (statutNorm === 'ANNULE' || statutNorm === 'EN ATTENTE' || statutNorm === 'REPORTE') {
        return;
      }

      const dateCmd = normaliserDateIso(cmd.date_commande || cmd.created_at);
      if (!dateCmd) return;
      if (dateDebut && dateCmd < dateDebut) return;
      if (dateFin && dateCmd > dateFin) return;

      const livreurNom = normaliserTexteRole(cmd.vendeur_livreur) || 'NON ASSIGNÉ';
      if (filtrageActif && !nomsCibles.has(livreurNom)) {
        return;
      }

      const fraisCmd = Math.max(0, Number(cmd.frais_livraison) || 0);
      const cle = `${dateCmd}__${livreurNom}`;

      if (!mapJourLivreur.has(cle)) {
        mapJourLivreur.set(cle, {
          cle,
          date: dateCmd,
          livreur: livreurNom,
          montantFrais: 0,
          nbCommandes: 0,
        });
      }

      const entry = mapJourLivreur.get(cle);
      entry.montantFrais += fraisCmd;
      entry.nbCommandes += 1;
    });

    const entreesTriees = Array.from(mapJourLivreur.values()).sort((a, b) => {
      if (a.date !== b.date) return a.date.localeCompare(b.date);
      return a.livreur.localeCompare(b.livreur);
    });

    const fraisParLivreurGlobal = new Map();
    entreesTriees.forEach((item) => {
      fraisParLivreurGlobal.set(
        item.livreur,
        (fraisParLivreurGlobal.get(item.livreur) || 0) + item.montantFrais
      );
    });

    const cumulSalaireParLivreur = new Map();
    const cumulFraisParLivreur = new Map();
    const resumeMap = new Map();

    const lignesJournalieres = entreesTriees.map((item, idx) => {
      const evalJour = calculerSalaireJournalierParGrille(
        item.montantFrais,
        tranches,
        typeComm,
        valComm
      );
      const salaireJour = Number(evalJour.salaire) || 0;
      const cumulPrecedentSalaire = cumulSalaireParLivreur.get(item.livreur) || 0;
      const cumulSalaireLivreur = cumulPrecedentSalaire + salaireJour;
      cumulSalaireParLivreur.set(item.livreur, cumulSalaireLivreur);

      const cumulPrecedentFrais = cumulFraisParLivreur.get(item.livreur) || 0;
      const cumulFraisLivreur = cumulPrecedentFrais + item.montantFrais;
      cumulFraisParLivreur.set(item.livreur, cumulFraisLivreur);

      const totalFraisLivreurPeriode = fraisParLivreurGlobal.get(item.livreur) || 0;
      const evalPrimeLivreur = calculerPrimeExceptionnelleGlobale(
        totalFraisLivreurPeriode,
        primesExc
      );

      if (!resumeMap.has(item.livreur)) {
        resumeMap.set(item.livreur, {
          livreur: item.livreur,
          joursActifs: 0,
          nbCommandes: 0,
          totalFrais: 0,
          cumulSalaire: 0,
          primeExceptionnelle: 0,
          libellePrime: evalPrimeLivreur.libellePrime,
          totalGeneral: 0,
        });
      }
      const resLiv = resumeMap.get(item.livreur);
      resLiv.joursActifs += 1;
      resLiv.nbCommandes += item.nbCommandes;
      resLiv.totalFrais += item.montantFrais;
      resLiv.cumulSalaire = cumulSalaireLivreur;
      resLiv.primeExceptionnelle = evalPrimeLivreur.prime;
      resLiv.libellePrime = evalPrimeLivreur.libellePrime;
      resLiv.totalGeneral = cumulSalaireLivreur + evalPrimeLivreur.prime;

      return {
        id: `${item.cle}_${idx}`,
        date: item.date,
        livreur: item.livreur,
        montantFrais: item.montantFrais,
        cumulFraisLivreur,
        montantSalaire: salaireJour,
        cumulSalaireLivreur,
        primeExceptionnelleLivreur: evalPrimeLivreur.prime,
        libellePrimeLivreur: evalPrimeLivreur.libellePrime,
        nbCommandes: item.nbCommandes,
        palier: evalJour.libellePalier,
      };
    });

    const livreursDisponibles = Array.from(resumeMap.keys()).sort((a, b) => a.localeCompare(b));

    const lignesFiltrees =
      filtreLivreurEtat && filtreLivreurEtat !== 'TOUS'
        ? lignesJournalieres.filter((l) => l.livreur === filtreLivreurEtat)
        : lignesJournalieres;

    const resumeFiltre =
      filtreLivreurEtat && filtreLivreurEtat !== 'TOUS'
        ? Array.from(resumeMap.values()).filter((r) => r.livreur === filtreLivreurEtat)
        : Array.from(resumeMap.values());

    // Regroupement en une feuille dédiée par livreur (trié chronologiquement par date pour chaque livreur)
    const feuillesMap = new Map();
    lignesFiltrees.forEach((ligne) => {
      if (!feuillesMap.has(ligne.livreur)) {
        feuillesMap.set(ligne.livreur, {
          livreur: ligne.livreur,
          lignes: [],
          totalCommandes: 0,
          totalFrais: 0,
          totalSalaire: 0,
        });
      }
      const feuille = feuillesMap.get(ligne.livreur);
      feuille.lignes.push(ligne);
      feuille.totalCommandes += Number(ligne.nbCommandes) || 0;
      feuille.totalFrais += Number(ligne.montantFrais) || 0;
      feuille.totalSalaire += Number(ligne.montantSalaire) || 0;
    });

    const feuillesParLivreur = Array.from(feuillesMap.values())
      .sort((a, b) => a.livreur.localeCompare(b.livreur))
      .map((f) => ({
        ...f,
        lignes: [...f.lignes].sort((a, b) => a.date.localeCompare(b.date)),
      }));

    const totalFraisPeriode = lignesFiltrees.reduce((acc, l) => acc + l.montantFrais, 0);
    const totalSalairePeriode = lignesFiltrees.reduce((acc, l) => acc + l.montantSalaire, 0);
    const totalPrimesExceptionnelles = resumeFiltre.reduce(
      (acc, r) => acc + (Number(r.primeExceptionnelle) || 0),
      0
    );
    const totalGeneralPeriode = totalSalairePeriode + totalPrimesExceptionnelles;
    const totalCommandesPeriode = lignesFiltrees.reduce((acc, l) => acc + l.nbCommandes, 0);

    return {
      lignesJournalieres,
      lignesFiltrees,
      feuillesParLivreur,
      resumeParLivreur: Array.from(resumeMap.values()),
      resumeFiltre,
      livreursDisponibles,
      totalFraisPeriode,
      totalSalairePeriode,
      totalPrimesExceptionnelles,
      totalGeneralPeriode,
      totalCommandesPeriode,
    };
  }, [
    challengeEtatActuel,
    permissions.lecture,
    commandesLivraison,
    dateDuJourStr,
    normaliserIntervalles,
    normaliserPrimesExceptionnelles,
    resoudreLivreursCiblesChallenge,
    calculerSalaireJournalierParGrille,
    calculerPrimeExceptionnelleGlobale,
    filtreLivreurEtat,
  ]);

  // --- IMPRESSION PROFESSIONNELLE DE L'ÉTAT ACTUALISÉ DES LIVREURS ---
  const imprimerEtatActualiseProfessionnel = useCallback(() => {
    if (!permissions.lecture) {
      afficherNotif(
        'Votre profil n’a pas le droit de consulter ni imprimer cet état.',
        'erreur',
        'Accès refusé'
      );
      return;
    }
    if (!challengeEtatActuel || typeof window === 'undefined') return;

    const dateEditionStr = obtenirDateHeureImpressionFr();
    const periodeDebutStr = formaterDateAffichage(challengeEtatActuel.date_debut);
    const periodeFinStr = formaterDateAffichage(challengeEtatActuel.date_fin);
    const nomChallengeStr = echapperHtml(challengeEtatActuel.nom_challenge || 'CHALLENGE COMMERCIAL');
    const nomEntrepriseAffiche = echapperHtml(
      nomEntrepriseActif || resoudreNomEntrepriseInitial(entrepriseIdActif)
    );
    const livreurFiltreLabel =
      filtreLivreurEtat && filtreLivreurEtat !== 'TOUS'
        ? echapperHtml(filtreLivreurEtat)
        : `TOUS LES LIVREURS (${etatChallengeCalcule.resumeFiltre.length})`;

    const resumeClassesParPerformance = [...etatChallengeCalcule.resumeFiltre].sort((a, b) => {
      const diffTotal = (Number(b.totalGeneral) || 0) - (Number(a.totalGeneral) || 0);
      if (diffTotal !== 0) return diffTotal;

      const diffFrais = (Number(b.totalFrais) || 0) - (Number(a.totalFrais) || 0);
      if (diffFrais !== 0) return diffFrais;

      const diffSalaire = (Number(b.cumulSalaire) || 0) - (Number(a.cumulSalaire) || 0);
      if (diffSalaire !== 0) return diffSalaire;

      const diffCmd = (Number(b.nbCommandes) || 0) - (Number(a.nbCommandes) || 0);
      if (diffCmd !== 0) return diffCmd;

      return String(a.livreur || '').localeCompare(String(b.livreur || ''), 'fr');
    });

    const lignesResumeHtml = resumeClassesParPerformance
      .map(
        (res, index) => `
        <tr>
          <td class="num-col">${index + 1}</td>
          <td class="bold uppercase">${echapperHtml(res.livreur)}</td>
          <td class="center">${Number(res.joursActifs || 0)} j</td>
          <td class="center">${Number(res.nbCommandes || 0)}</td>
          <td class="right mono">${Number(res.totalFrais || 0).toLocaleString('fr-FR')} F</td>
          <td class="right mono text-emerald">${Number(res.cumulSalaire || 0).toLocaleString('fr-FR')} F</td>
          <td class="right mono text-purple">+${Number(res.primeExceptionnelle || 0).toLocaleString('fr-FR')} F<div class="sub-note">${echapperHtml(res.libellePrime)}</div></td>
          <td class="right mono total-cell">${Number(res.totalGeneral || 0).toLocaleString('fr-FR')} F</td>
        </tr>`
      )
      .join('');

    const feuillesParLivreurHtml = etatChallengeCalcule.feuillesParLivreur
      .map((feuille, idxFeuille) => {
        const lignesFeuilleHtml = feuille.lignes
          .map(
            (ligne) => `
            <tr>
              <td class="mono">${echapperHtml(formaterDateAffichage(ligne.date))}</td>
              <td class="center">${Number(ligne.nbCommandes || 0)}</td>
              <td>${echapperHtml(ligne.palier)}</td>
              <td class="right mono">${Number(ligne.montantFrais || 0).toLocaleString('fr-FR')} F<div class="sub-note">Cumul : ${Number(ligne.cumulFraisLivreur || 0).toLocaleString('fr-FR')} F</div></td>
              <td class="right mono text-emerald">${Number(ligne.montantSalaire || 0).toLocaleString('fr-FR')} F<div class="sub-note">Cumul : ${Number(ligne.cumulSalaireLivreur || 0).toLocaleString('fr-FR')} F</div></td>
            </tr>`
          )
          .join('');

        return `
          <div class="driver-sheet ${idxFeuille > 0 ? 'page-break-sheet' : ''}">
            <div class="driver-sheet-header">
              <span>🛵 FEUILLE LIVREUR : <strong>${echapperHtml(feuille.livreur)}</strong></span>
              <span class="driver-sheet-meta">Challenge : ${nomChallengeStr} &bull; Du ${echapperHtml(periodeDebutStr)} au ${echapperHtml(periodeFinStr)}</span>
            </div>
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th class="center">Cmd</th>
                  <th>Palier / Règle</th>
                  <th class="right">Montant Frais / Jour</th>
                  <th class="right">Montant Salaire / Jour</th>
                </tr>
              </thead>
              <tbody>
                ${lignesFeuilleHtml}
              </tbody>
              <tfoot>
                <tr>
                  <td>TOTAL LIVREUR (${feuille.lignes.length} jour(s))</td>
                  <td class="center mono">${Number(feuille.totalCommandes || 0)}</td>
                  <td>—</td>
                  <td class="right mono">${Number(feuille.totalFrais || 0).toLocaleString('fr-FR')} F</td>
                  <td class="right mono">${Number(feuille.totalSalaire || 0).toLocaleString('fr-FR')} F</td>
                </tr>
              </tfoot>
            </table>
          </div>`;
      })
      .join('');

    const htmlDocument = `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8" />
  <title>État Actualisé — ${nomChallengeStr}</title>
  <style>
    @page {
      size: A4 portrait;
      margin: 9mm 9mm 10mm 9mm;
    }
    * {
      box-sizing: border-box;
    }
    body {
      font-family: "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      color: #0f172a;
      background: #ffffff;
      margin: 0;
      padding: 0;
      font-size: 12px;
      line-height: 1.38;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .doc-header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      border-bottom: 2.5px solid #0f172a;
      padding-bottom: 8px;
      margin-bottom: 10px;
      gap: 10px;
    }
    .brand-tag {
      display: inline-block;
      background: #0f172a;
      color: #ffffff;
      font-size: 9.5px;
      font-weight: 800;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      padding: 2px 7px;
      border-radius: 3px;
      margin-bottom: 4px;
    }
    .doc-title {
      font-size: 18px;
      font-weight: 900;
      text-transform: uppercase;
      color: #0f172a;
      margin: 0 0 3px 0;
    }
    .doc-subtitle {
      font-size: 11px;
      color: #334155;
      margin: 0 0 1px 0;
    }
    .meta-box {
      text-align: right;
      background: #f8fafc;
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      padding: 6px 9px;
      font-size: 10.5px;
      min-width: 195px;
      margin-left: auto;
    }
    .meta-company {
      font-size: 12px;
      font-weight: 900;
      text-transform: uppercase;
      color: #0f172a;
      margin-bottom: 2px;
    }
    .meta-box div {
      margin-bottom: 2px;
    }
    .meta-box div:last-child {
      margin-bottom: 0;
    }
    .kpi-grid {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 7px;
      margin-bottom: 11px;
    }
    .kpi-card {
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      padding: 6px 8px;
      background: #f8fafc;
    }
    .kpi-card.highlight {
      background: #fffbeb;
      border-color: #d97706;
    }
    .kpi-label {
      font-size: 9px;
      font-weight: 800;
      text-transform: uppercase;
      color: #475569;
      display: block;
      margin-bottom: 2px;
    }
    .kpi-value {
      font-size: 14px;
      font-weight: 900;
      font-family: "Consolas", "Courier New", monospace;
      color: #0f172a;
    }
    .kpi-card.highlight .kpi-value {
      color: #92400e;
    }
    .section-title {
      font-size: 11.5px;
      font-weight: 900;
      text-transform: uppercase;
      letter-spacing: 0.03em;
      color: #0f172a;
      background: #f1f5f9;
      border-left: 4px solid #059669;
      padding: 5px 8px;
      margin: 10px 0 6px 0;
    }
    .driver-sheet {
      margin-top: 8px;
    }
    .page-break-sheet {
      page-break-before: always;
      break-before: page;
    }
    .driver-sheet-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 4px 8px;
      background: #eff6ff;
      border: 1px solid #bfdbfe;
      border-left: 4px solid #1d4ed8;
      border-radius: 6px;
      padding: 5px 9px;
      margin-bottom: 5px;
      font-size: 11px;
      color: #1e3a8a;
    }
    .driver-sheet-meta {
      font-size: 9.5px;
      color: #475569;
      font-weight: 600;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 10px;
      font-size: 11px;
      table-layout: auto;
    }
    thead {
      display: table-header-group;
    }
    tr {
      page-break-inside: avoid;
      break-inside: avoid;
    }
    th {
      background: #0f172a;
      color: #ffffff;
      font-weight: 800;
      text-transform: uppercase;
      font-size: 9px;
      letter-spacing: 0.02em;
      padding: 5px 6px;
      border: 1px solid #0f172a;
      text-align: left;
    }
    td {
      padding: 4.5px 6px;
      border: 1px solid #e2e8f0;
      vertical-align: top;
      word-break: break-word;
    }
    tbody tr:nth-child(even) {
      background: #f8fafc;
    }
    tfoot td {
      background: #ecfdf5;
      border: 1px solid #a7f3d0;
      font-weight: 900;
      color: #064e3b;
      padding: 5.5px 6px;
      font-size: 11.5px;
    }
    .right { text-align: right; }
    .center { text-align: center; }
    .num-col { text-align: center; width: 24px; color: #64748b; font-weight: 700; }
    .bold { font-weight: 800; }
    .uppercase { text-transform: uppercase; }
    .mono { font-family: "Consolas", "Courier New", monospace; }
    .text-emerald { color: #047857; font-weight: 800; }
    .text-purple { color: #6d28d9; font-weight: 800; }
    .total-cell {
      background: #fef3c7 !important;
      color: #78350f;
      font-weight: 900;
    }
    .sub-note {
      font-family: "Segoe UI", Arial, sans-serif;
      font-size: 9px;
      color: #475569;
      font-weight: 600;
      margin-top: 1px;
    }
    .signatures {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 10px;
      margin-top: 14px;
      page-break-inside: avoid;
      break-inside: avoid;
    }
    .sig-box {
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      padding: 6px 8px;
      min-height: 68px;
      background: #ffffff;
    }
    .sig-title {
      font-size: 9.5px;
      font-weight: 800;
      text-transform: uppercase;
      color: #334155;
      border-bottom: 1px dashed #cbd5e1;
      padding-bottom: 3px;
      margin-bottom: 28px;
    }
    .sig-caption {
      font-size: 8.5px;
      color: #64748b;
      text-align: center;
    }
    .doc-footer {
      margin-top: 10px;
      padding-top: 5px;
      border-top: 1px solid #e2e8f0;
      display: flex;
      justify-content: space-between;
      font-size: 9px;
      color: #64748b;
    }
    .no-print-bar {
      text-align: center;
      padding: 10px;
      background: #f1f5f9;
      border-bottom: 1px solid #cbd5e1;
      margin-bottom: 10px;
    }
    .btn-print-now {
      background: #059669;
      color: #fff;
      border: none;
      padding: 7px 16px;
      border-radius: 6px;
      font-weight: 800;
      font-size: 12px;
      cursor: pointer;
      text-transform: uppercase;
    }
    @media print {
      .no-print-bar { display: none !important; }
    }
  </style>
</head>
<body>
  <div class="no-print-bar">
    <button class="btn-print-now" onclick="window.print()">🖨️ Lancer l'impression / Enregistrer en PDF</button>
  </div>

  <div class="doc-header">
    <div>
      <span class="brand-tag">4TS Suite Manager • Module ${echapperHtml(moduleActuel)}</span>
      <h1 class="doc-title">État Actualisé des Livreurs — Challenge</h1>
      <p class="doc-subtitle">
        <strong>Challenge :</strong> ${nomChallengeStr} &nbsp;|&nbsp;
        <strong>Période :</strong> du <strong>${echapperHtml(periodeDebutStr)}</strong> au <strong>${echapperHtml(periodeFinStr)}</strong>
      </p>
      <p class="doc-subtitle">
        <strong>Périmètre :</strong> ${livreurFiltreLabel} &nbsp;|&nbsp;
        <strong>Commandes livrées :</strong> ${Number(etatChallengeCalcule.totalCommandesPeriode || 0)}
      </p>
    </div>
    <div class="meta-box">
      <div class="meta-company">${nomEntrepriseAffiche}</div>
      <div><strong>Édité le :</strong> ${echapperHtml(dateEditionStr)}</div>
      <div><strong>Format date :</strong> JJ/MM/AAAA</div>
    </div>
  </div>

  <div class="kpi-grid">
    <div class="kpi-card">
      <span class="kpi-label">Cumul Global Frais</span>
      <span class="kpi-value">${Number(etatChallengeCalcule.totalFraisPeriode || 0).toLocaleString('fr-FR')} F</span>
    </div>
    <div class="kpi-card">
      <span class="kpi-label">Rémunération Standard</span>
      <span class="kpi-value">${Number(etatChallengeCalcule.totalSalairePeriode || 0).toLocaleString('fr-FR')} F</span>
    </div>
    <div class="kpi-card">
      <span class="kpi-label">Primes Exceptionnelles</span>
      <span class="kpi-value">+${Number(etatChallengeCalcule.totalPrimesExceptionnelles || 0).toLocaleString('fr-FR')} F</span>
    </div>
    <div class="kpi-card highlight">
      <span class="kpi-label">Total Général à Verser</span>
      <span class="kpi-value">${Number(etatChallengeCalcule.totalGeneralPeriode || 0).toLocaleString('fr-FR')} F</span>
    </div>
  </div>

  <div class="section-title">1. Synthèse Consolidée par Livreur (Standard + Prime Exceptionnelle sur Cumul Global)</div>
  <table>
    <thead>
      <tr>
        <th class="center">#</th>
        <th>Livreur</th>
        <th class="center">Jours</th>
        <th class="center">Cmd</th>
        <th class="right">Cumul Frais</th>
        <th class="right">Salaire Standard</th>
        <th class="right">Prime Exceptionnelle</th>
        <th class="right">Total à Verser</th>
      </tr>
    </thead>
    <tbody>
      ${
        lignesResumeHtml ||
        '<tr><td colspan="8" class="center">Aucune donnée consolidée sur la période.</td></tr>'
      }
    </tbody>
    ${
      resumeClassesParPerformance.length > 0
        ? `<tfoot>
          <tr>
            <td colspan="3">TOTAL GÉNÉRAL (${resumeClassesParPerformance.length} livreur(s))</td>
            <td class="center mono">${Number(etatChallengeCalcule.totalCommandesPeriode || 0)}</td>
            <td class="right mono">${Number(etatChallengeCalcule.totalFraisPeriode || 0).toLocaleString('fr-FR')} F</td>
            <td class="right mono">${Number(etatChallengeCalcule.totalSalairePeriode || 0).toLocaleString('fr-FR')} F</td>
            <td class="right mono">+${Number(etatChallengeCalcule.totalPrimesExceptionnelles || 0).toLocaleString('fr-FR')} F</td>
            <td class="right mono">${Number(etatChallengeCalcule.totalGeneralPeriode || 0).toLocaleString('fr-FR')} F</td>
          </tr>
        </tfoot>`
        : ''
    }
  </table>

  <div class="section-title">2. Détail Chronologique par Journée — Une Feuille par Livreur</div>
  ${
    feuillesParLivreurHtml ||
    '<table><tbody><tr><td class="center">Aucune ligne journalière enregistrée sur cette période.</td></tr></tbody></table>'
  }

  <div class="signatures">
    <div class="sig-box">
      <div class="sig-title">Superviseur / Exploitation</div>
      <div class="sig-caption">Date, cachet et signature</div>
    </div>
    <div class="sig-box">
      <div class="sig-title">Comptabilité / Validation</div>
      <div class="sig-caption">Contrôle des cumuls et primes</div>
    </div>
    <div class="sig-box">
      <div class="sig-title">Direction Générale</div>
      <div class="sig-caption">Bon pour accord et paiement</div>
    </div>
  </div>

  <div class="doc-footer">
    <span>${nomEntrepriseAffiche} — ${nomChallengeStr}</span>
    <span>Édité le ${echapperHtml(dateEditionStr)}</span>
  </div>
</body>
</html>`;

    const fenetreImpression = window.open('', '_blank', 'width=960,height=760,scrollbars=yes');
    if (fenetreImpression && fenetreImpression.document) {
      fenetreImpression.document.open();
      fenetreImpression.document.write(htmlDocument);
      fenetreImpression.document.close();
      fenetreImpression.focus();
      setTimeout(() => {
        try {
          fenetreImpression.print();
        } catch (e) {}
      }, 300);
    } else {
      afficherNotif(
        'Veuillez autoriser les fenêtres contextuelles (pop-ups) dans votre navigateur pour lancer l’impression professionnelle.',
        'info',
        'Impression bloquée'
      );
    }
  }, [
    permissions.lecture,
    challengeEtatActuel,
    nomEntrepriseActif,
    entrepriseIdActif,
    filtreLivreurEtat,
    etatChallengeCalcule,
    moduleActuel,
  ]);

  // --- OUVERTURE INSTANTANÉE DE L'ÉTAT ACTUALISÉ ---
  const ouvrirEtatChallengeActualise = useCallback(
    (challengeItem) => {
      if (!permissions.lecture) {
        afficherNotif(
          'Votre profil n’a pas le droit de consulter l’état actualisé des challenges.',
          'erreur',
          'Accès refusé'
        );
        return;
      }
      setChallengeEtatActuel(challengeItem);
      setFiltreLivreurEtat('TOUS');
      if (commandesLivraison.length === 0) {
        const cacheCmds = localSync.recupererDonneesLocales(cleCacheCommandesLivraison);
        if (Array.isArray(cacheCmds) && cacheCmds.length > 0) {
          setCommandesLivraison(cacheCmds);
        }
      }
      if (typeof navigator === 'undefined' || navigator.onLine) {
        synchroniserCommandesLivraisonTempsReel(true);
      }
    },
    [
      permissions.lecture,
      commandesLivraison.length,
      cleCacheCommandesLivraison,
      synchroniserCommandesLivraisonTempsReel,
    ]
  );

  // --- OUVERTURE INSTANTANÉE DU SIMULATEUR ---
  const ouvrirModaleSimulation = useCallback(
    (challengeRef = null) => {
      if (challengeRef) {
        setModeSimulation(challengeRef.type_commission || 'INTERVALLES_JOUR');
        setValeurSimFixe(Number(challengeRef.valeur_commission) || 0);
        setIntervallesSimulation(normaliserIntervalles(challengeRef.intervalles_journaliers));
        setPrimesSimulation(normaliserPrimesExceptionnelles(challengeRef.primes_exceptionnelles));
      } else {
        setModeSimulation(nouveauChallenge.type_commission || 'INTERVALLES_JOUR');
        setValeurSimFixe(Number(nouveauChallenge.valeur_commission) || 0);
        setIntervallesSimulation(normaliserIntervalles(nouveauChallenge.intervalles_journaliers));
        setPrimesSimulation(normaliserPrimesExceptionnelles(nouveauChallenge.primes_exceptionnelles));
      }
      setModalSimulationOuverte(true);
    },
    [
      nouveauChallenge.type_commission,
      nouveauChallenge.valeur_commission,
      nouveauChallenge.intervalles_journaliers,
      nouveauChallenge.primes_exceptionnelles,
      normaliserIntervalles,
      normaliserPrimesExceptionnelles,
    ]
  );

  const appliquerSimulationAuChallenge = () => {
    if (challengeEnEdition && !permissions.modification) {
      afficherNotif(
        'Votre profil n’a pas le droit de modifier ce challenge.',
        'erreur',
        'Action non autorisée'
      );
      return;
    }
    if (!challengeEnEdition && !permissions.creation) {
      afficherNotif(
        'Votre profil n’a pas le droit de créer un challenge.',
        'erreur',
        'Action non autorisée'
      );
      return;
    }
    setNouveauChallenge((prev) => ({
      ...prev,
      type_commission: modeSimulation,
      valeur_commission: valeurSimFixe,
      intervalles_journaliers: normaliserIntervalles(intervallesSimulation),
      primes_exceptionnelles: normaliserPrimesExceptionnelles(primesSimulation),
    }));
    setModalSimulationOuverte(false);
    afficherNotif('Paramètres de simulation appliqués au challenge.', 'succes', 'Simulation appliquée');
  };

  useEffect(() => {
    localSync.synchroniserVersCloud(supabase);
  }, [entrepriseIdActif, moduleActuel]);

  const ajouterIntervalleJournalier = (cible = 'FORM') => {
    const source = cible === 'SIM' ? intervallesSimulation : nouveauChallenge.intervalles_journaliers;
    const tranchesActuelles = normaliserIntervalles(source);
    const derniere = tranchesActuelles[tranchesActuelles.length - 1];
    const prochainMin = derniere
      ? derniere.max !== '' && derniere.max !== null && !isNaN(Number(derniere.max))
        ? Number(derniere.max) + 1
        : Number(derniere.min || 0) + 1500
      : 5000;

    const nouvelleListe = [
      ...tranchesActuelles,
      {
        id: `palier-${Date.now()}-${tranchesActuelles.length + 1}`,
        min: prochainMin,
        max: prochainMin + 1500,
        salaire_journalier: 2000,
      },
    ];

    if (cible === 'SIM') {
      setIntervallesSimulation(nouvelleListe);
    } else {
      setNouveauChallenge({ ...nouveauChallenge, intervalles_journaliers: nouvelleListe });
    }
  };

  const modifierIntervalleJournalier = (idTranche, champ, valeur, cible = 'FORM') => {
    const source = cible === 'SIM' ? intervallesSimulation : nouveauChallenge.intervalles_journaliers;
    const tranchesActuelles = normaliserIntervalles(source);
    const maj = tranchesActuelles.map((t) => {
      if (t.id !== idTranche) return t;
      if (champ === 'max') {
        return { ...t, max: valeur === '' ? '' : Number(valeur) };
      }
      return { ...t, [champ]: valeur === '' ? 0 : Number(valeur) };
    });

    if (cible === 'SIM') {
      setIntervallesSimulation(maj);
    } else {
      setNouveauChallenge({ ...nouveauChallenge, intervalles_journaliers: maj });
    }
  };

  const supprimerIntervalleJournalier = (idTranche, cible = 'FORM') => {
    const source = cible === 'SIM' ? intervallesSimulation : nouveauChallenge.intervalles_journaliers;
    const tranchesActuelles = normaliserIntervalles(source);
    if (tranchesActuelles.length <= 1) return;
    const filtre = tranchesActuelles.filter((t) => t.id !== idTranche);

    if (cible === 'SIM') {
      setIntervallesSimulation(filtre);
    } else {
      setNouveauChallenge({ ...nouveauChallenge, intervalles_journaliers: filtre });
    }
  };

  const ajouterPrimeExceptionnelle = (cible = 'FORM') => {
    const source = cible === 'SIM' ? primesSimulation : nouveauChallenge.primes_exceptionnelles;
    const primesActuelles = normaliserPrimesExceptionnelles(source);
    const derniere = primesActuelles[primesActuelles.length - 1];
    const prochainMin = derniere
      ? derniere.cumul_max !== '' && derniere.cumul_max !== null && !isNaN(Number(derniere.cumul_max))
        ? Number(derniere.cumul_max) + 1
        : Number(derniere.cumul_min || 336000) + 144000
      : 336000;

    const nouvelleListe = [
      ...primesActuelles,
      {
        id: `prime-exc-${Date.now()}-${primesActuelles.length + 1}`,
        cumul_min: prochainMin,
        cumul_max: '',
        prime: 25000,
      },
    ];

    if (cible === 'SIM') {
      setPrimesSimulation(nouvelleListe);
    } else {
      setNouveauChallenge({ ...nouveauChallenge, primes_exceptionnelles: nouvelleListe });
    }
  };

  const modifierPrimeExceptionnelle = (idPrime, champ, valeur, cible = 'FORM') => {
    const source = cible === 'SIM' ? primesSimulation : nouveauChallenge.primes_exceptionnelles;
    const primesActuelles = normaliserPrimesExceptionnelles(source);
    const maj = primesActuelles.map((p) => {
      if (p.id !== idPrime) return p;
      if (champ === 'cumul_max') {
        return { ...p, cumul_max: valeur === '' ? '' : Number(valeur) };
      }
      return { ...p, [champ]: valeur === '' ? 0 : Number(valeur) };
    });

    if (cible === 'SIM') {
      setPrimesSimulation(maj);
    } else {
      setNouveauChallenge({ ...nouveauChallenge, primes_exceptionnelles: maj });
    }
  };

  const supprimerPrimeExceptionnelle = (idPrime, cible = 'FORM') => {
    const source = cible === 'SIM' ? primesSimulation : nouveauChallenge.primes_exceptionnelles;
    const primesActuelles = normaliserPrimesExceptionnelles(source);
    const filtre = primesActuelles.filter((p) => p.id !== idPrime);

    if (cible === 'SIM') {
      setPrimesSimulation(filtre);
    } else {
      setNouveauChallenge({ ...nouveauChallenge, primes_exceptionnelles: filtre });
    }
  };

  const obtenirNombreJoursFacteur = () => {
    if (periodeSimulation === 'JOUR') return 1;
    if (periodeSimulation === 'SEMAINE') return 7;
    if (periodeSimulation === 'MOIS') return 26;
    if (periodeSimulation === 'PERSONNALISE') return parseInt(nbJoursPerso) || 1;
    return 1;
  };

  const nombreJours = obtenirNombreJoursFacteur();
  const volumeTotalPeriode =
    (parseInt(volumeCourses) || 0) * (periodeSimulation === 'JOUR' ? 1 : nombreJours);
  const totalFraisLivraisonSimulation = volumeTotalPeriode * (parseFloat(fraisMoyen) || 0);
  const fraisJourSimule = parseFloat(fraisJournalierTest) || 0;
  const resultatTrancheJour = calculerSalaireJournalierParGrille(
    fraisJourSimule,
    intervallesSimulation,
    'INTERVALLES_JOUR',
    0
  );

  const calculerSimulationCommission = () => {
    if (modeSimulation === 'INTERVALLES_JOUR') {
      return resultatTrancheJour.salaire * nombreJours;
    }
    const valComm = parseFloat(valeurSimFixe) || 0;
    if (modeSimulation === 'POURCENTAGE') {
      return (totalFraisLivraisonSimulation * valComm) / 100;
    }
    return valComm * volumeTotalPeriode;
  };

  const resultatPrimeSimulation = calculerPrimeExceptionnelleGlobale(
    parseFloat(cumulGlobalTest) || 0,
    primesSimulation
  );

  const enregistrerChallenge = async (e) => {
    e.preventDefault();
    if (enTrainDeSauvegarder) return;

    if (challengeEnEdition && !permissions.modification) {
      afficherNotif(
        'Votre profil n’a pas le droit de modifier les challenges.',
        'erreur',
        'Action non autorisée'
      );
      return;
    }
    if (!challengeEnEdition && !permissions.creation) {
      afficherNotif(
        'Votre profil n’a pas le droit de créer des challenges.',
        'erreur',
        'Action non autorisée'
      );
      return;
    }

    const tranchesValides = normaliserIntervalles(nouveauChallenge.intervalles_journaliers);
    if (nouveauChallenge.type_commission === 'INTERVALLES_JOUR') {
      const invalide = tranchesValides.some(
        (t) => t.max !== '' && Number(t.max) < Number(t.min)
      );
      if (invalide) {
        afficherNotif(
          'Vérifiez vos intervalles journaliers : la borne maximale doit être supérieure ou égale à la borne minimale.',
          'erreur',
          'Intervalle invalide'
        );
        return;
      }
    }

    const primesValides = normaliserPrimesExceptionnelles(nouveauChallenge.primes_exceptionnelles);
    const primeInvalide = primesValides.some(
      (p) => p.cumul_max !== '' && Number(p.cumul_max) < Number(p.cumul_min)
    );
    if (primeInvalide) {
      afficherNotif(
        'Vérifiez vos paliers de prime exceptionnelle : le cumul maximum doit être supérieur ou égal au cumul minimum.',
        'erreur',
        'Palier de prime invalide'
      );
      return;
    }

    setEnTrainDeSauvegarder(true);
    try {
      let userIdAuth = null;
      try {
        const { data: authData } = await supabase.auth.getUser();
        if (authData?.user?.id) userIdAuth = authData.user.id;
      } catch (eAuth) {}

      if (!userIdAuth && typeof window !== 'undefined') {
        const uObj = lireObjetUserLocalStorage();
        if (uObj) {
          userIdAuth = uObj.auth_id || uObj.user_id || null;
        }
      }

      const payloadChallenge = {
        id_entreprise: entrepriseIdActif,
        module: moduleActuel,
        nom_challenge: nouveauChallenge.nom_challenge.trim().toUpperCase(),
        type_commission: nouveauChallenge.type_commission,
        valeur_commission:
          nouveauChallenge.type_commission === 'INTERVALLES_JOUR'
            ? Number(tranchesValides[0]?.salaire_journalier) || 0
            : parseFloat(nouveauChallenge.valeur_commission) || 0,
        applique_sur: moduleActuel === 'LIVRAISON' ? 'FRAIS_DE_LIVRAISON' : 'CHIFFRE_DAIRES',
        date_debut: normaliserDateIso(nouveauChallenge.date_debut) || dateDuJourStr,
        date_fin: normaliserDateIso(nouveauChallenge.date_fin) || dateDuJourStr,
        employes_concernes: JSON.stringify(nouveauChallenge.employes_concernes),
        statuts_concernes: JSON.stringify(nouveauChallenge.statuts_concernes),
        intervalles_journaliers: JSON.stringify(tranchesValides),
        primes_exceptionnelles: JSON.stringify(primesValides),
        ...(userIdAuth ? { user_id: userIdAuth } : {}),
      };

      const sauvegarderAvecRepliColonnes = async (actionFn) => {
        try {
          return await actionFn(payloadChallenge);
        } catch (err) {
          const msgErr = err?.message || '';
          if (
            msgErr.includes('intervalles_journaliers') ||
            msgErr.includes('primes_exceptionnelles') ||
            msgErr.includes('user_id')
          ) {
            const { intervalles_journaliers, primes_exceptionnelles, user_id, ...sansOptionnelles } =
              payloadChallenge;
            return await actionFn(sansOptionnelles);
          }
          throw err;
        }
      };

      if (challengeEnEdition) {
        if (!navigator.onLine) {
          ajouterActionHorsLigne('UPDATE_CHALLENGE', {
            id: challengeEnEdition.id,
            data: payloadChallenge,
          });
          const listeMaj = challenges.map((c) =>
            c.id === challengeEnEdition.id ? { ...c, ...payloadChallenge } : c
          );
          setChallenges(listeMaj);
          localSync.sauvegarderDonneesLocales(cleCacheChallenges, listeMaj);
          fermerModaleChallenge();
          afficherNotif(
            'Challenge mis à jour localement (mode hors ligne).',
            'info',
            'Mode Hors Ligne'
          );
          setEnTrainDeSauvegarder(false);
          return;
        }

        await sauvegarderAvecRepliColonnes(async (dataToSave) => {
          const { error } = await supabase
            .from('challenges_commerciaux')
            .update(dataToSave)
            .eq('id', challengeEnEdition.id);
          if (error) throw error;
        });

        const listeMaj = challenges.map((c) =>
          c.id === challengeEnEdition.id ? { ...c, ...payloadChallenge } : c
        );
        setChallenges(listeMaj);
        localSync.sauvegarderDonneesLocales(cleCacheChallenges, listeMaj);
        fermerModaleChallenge();
        chargerChallenges(true);
        afficherNotif(
          'Challenge commercial mis à jour avec succès.',
          'succes',
          'Mise à jour réussie'
        );
      } else {
        if (!navigator.onLine) {
          const nouvelObjetLocal = {
            ...payloadChallenge,
            id: 'temp_' + Date.now(),
            created_at: new Date().toISOString(),
          };
          ajouterActionHorsLigne('INSERT_CHALLENGE', payloadChallenge);
          const listeMaj = [nouvelObjetLocal, ...challenges];
          setChallenges(listeMaj);
          localSync.sauvegarderDonneesLocales(cleCacheChallenges, listeMaj);
          fermerModaleChallenge();
          afficherNotif(
            'Challenge créé localement (mode hors ligne).',
            'info',
            'Mode Hors Ligne'
          );
          setEnTrainDeSauvegarder(false);
          return;
        }

        const insertedRows = await sauvegarderAvecRepliColonnes(async (dataToInsert) => {
          const { data, error } = await supabase
            .from('challenges_commerciaux')
            .insert([dataToInsert])
            .select();
          if (error) throw error;
          return data;
        });

        const nouvelObjet =
          (insertedRows && insertedRows[0]) || { ...payloadChallenge, id: 'temp_' + Date.now() };
        const listeMaj = [nouvelObjet, ...challenges];
        setChallenges(listeMaj);
        localSync.sauvegarderDonneesLocales(cleCacheChallenges, listeMaj);

        fermerModaleChallenge();
        chargerChallenges(true);
        afficherNotif(
          'Challenge commercial enregistré avec succès.',
          'succes',
          'Enregistrement validé'
        );
      }
    } catch (err) {
      const messageErreur = err?.message || 'Erreur inconnue lors de l’enregistrement.';
      afficherNotif(messageErreur, 'erreur', 'Erreur d’enregistrement');
    } finally {
      setEnTrainDeSauvegarder(false);
    }
  };

  const reinitialiserFormulaireChallenge = useCallback(() => {
    setChallengeEnEdition(null);
    setStatutSelectionnePourAffichage(null);
    setNouveauChallenge({
      nom_challenge: '',
      type_commission: moduleActuel === 'LIVRAISON' ? 'INTERVALLES_JOUR' : 'POURCENTAGE',
      valeur_commission: 0,
      applique_sur: moduleActuel === 'LIVRAISON' ? 'FRAIS_DE_LIVRAISON' : 'CHIFFRE_DAIRES',
      date_debut: dateDuJourStr,
      date_fin: dateDuJourStr,
      employes_concernes: [],
      statuts_concernes:
        moduleActuel === 'LIVRAISON' ? ['LIVREUR'] : [rolesDefautModuleActuel[0] || 'COMMERCIAL'],
      intervalles_journaliers: GRILLE_DEFAUT_LIVREUR,
      primes_exceptionnelles: PRIMES_EXCEPTIONNELLES_DEFAUT,
    });
  }, [moduleActuel, dateDuJourStr, rolesDefautModuleActuel]);

  // --- OUVERTURE INSTANTANÉE DU FORMULAIRE NOUVEAU CHALLENGE ---
  const ouvrirModaleNouveauChallenge = useCallback(() => {
    if (enTrainDeSauvegarder) return;
    if (!permissions.creation) {
      afficherNotif(
        'Votre profil n’a pas le droit de créer des challenges.',
        'erreur',
        'Accès refusé'
      );
      return;
    }
    reinitialiserFormulaireChallenge();
    setModalChallengeOuverte(true);
    if (navigator.onLine) {
      synchroniserPersonnelEtRolesTempsReel();
    }
  }, [
    enTrainDeSauvegarder,
    permissions.creation,
    reinitialiserFormulaireChallenge,
    synchroniserPersonnelEtRolesTempsReel,
  ]);

  // --- OUVERTURE INSTANTANÉE DE L'ÉDITION D'UNE LIGNE ---
  const ouvrirEdition = useCallback(
    (item) => {
      if (enTrainDeSauvegarder) return;
      if (!permissions.modification) {
        afficherNotif(
          'Votre profil n’a pas le droit de modifier des challenges.',
          'erreur',
          'Accès refusé'
        );
        return;
      }
      setChallengeEnEdition(item);
      let employesParsed = [];
      let statutsParsed =
        moduleActuel === 'LIVRAISON' ? ['LIVREUR'] : [rolesDefautModuleActuel[0] || 'COMMERCIAL'];
      try {
        if (item.employes_concernes)
          employesParsed =
            typeof item.employes_concernes === 'string'
              ? JSON.parse(item.employes_concernes)
              : item.employes_concernes;
        if (item.statuts_concernes)
          statutsParsed =
            typeof item.statuts_concernes === 'string'
              ? JSON.parse(item.statuts_concernes)
              : item.statuts_concernes;
      } catch (e) {}

      setNouveauChallenge({
        nom_challenge: item.nom_challenge || '',
        type_commission:
          item.type_commission ||
          (moduleActuel === 'LIVRAISON' ? 'INTERVALLES_JOUR' : 'POURCENTAGE'),
        valeur_commission: item.valeur_commission || 0,
        applique_sur:
          item.applique_sur ||
          (moduleActuel === 'LIVRAISON' ? 'FRAIS_DE_LIVRAISON' : 'CHIFFRE_DAIRES'),
        date_debut: normaliserDateIso(item.date_debut) || dateDuJourStr,
        date_fin: normaliserDateIso(item.date_fin) || dateDuJourStr,
        employes_concernes: Array.isArray(employesParsed) ? employesParsed.map(String) : [],
        statuts_concernes: Array.isArray(statutsParsed)
          ? statutsParsed.map((s) => normaliserTexteRole(s))
          : [],
        intervalles_journaliers: normaliserIntervalles(item.intervalles_journaliers),
        primes_exceptionnelles: normaliserPrimesExceptionnelles(item.primes_exceptionnelles),
      });
      setModalChallengeOuverte(true);
      if (navigator.onLine) {
        synchroniserPersonnelEtRolesTempsReel();
      }
    },
    [
      enTrainDeSauvegarder,
      permissions.modification,
      moduleActuel,
      rolesDefautModuleActuel,
      dateDuJourStr,
      normaliserIntervalles,
      normaliserPrimesExceptionnelles,
      synchroniserPersonnelEtRolesTempsReel,
    ]
  );

  const fermerModaleChallenge = () => {
    if (enTrainDeSauvegarder) return;
    setModalChallengeOuverte(false);
    setChallengeEnEdition(null);
    setStatutSelectionnePourAffichage(null);
  };

  const executerSuppressionChallenge = async () => {
    if (!challengeEnEdition) return;
    if (!permissions.suppression) {
      afficherNotif(
        'Votre profil n’a pas le droit de supprimer des challenges.',
        'erreur',
        'Action non autorisée'
      );
      return;
    }
    setModalConfirmation(null);
    setEnTrainDeSauvegarder(true);
    try {
      const { error } = await supabase
        .from('challenges_commerciaux')
        .delete()
        .eq('id', challengeEnEdition.id);
      if (error) throw error;

      const listeMaj = challenges.filter((c) => c.id !== challengeEnEdition.id);
      setChallenges(listeMaj);
      localSync.sauvegarderDonneesLocales(cleCacheChallenges, listeMaj);
      fermerModaleChallenge();
      chargerChallenges(true);
      afficherNotif('Challenge supprimé avec succès.', 'succes', 'Suppression confirmée');
    } catch (err) {
      afficherNotif(err?.message || 'Erreur lors de la suppression.', 'erreur', 'Erreur');
    } finally {
      setEnTrainDeSauvegarder(false);
    }
  };

  const supprimerChallenge = () => {
    if (enTrainDeSauvegarder || !challengeEnEdition) return;

    if (!permissions.suppression) {
      afficherNotif(
        'Votre profil n’a pas le droit de supprimer des challenges.',
        'erreur',
        'Action non autorisée'
      );
      return;
    }

    if (!navigator.onLine) {
      afficherNotif(
        'Impossible de supprimer un challenge en mode hors ligne.',
        'erreur',
        'Mode Hors Ligne'
      );
      return;
    }

    setModalConfirmation({
      titre: 'Supprimer le challenge',
      message: `Voulez-vous vraiment supprimer définitivement le challenge "${challengeEnEdition.nom_challenge}" ?`,
      onConfirm: executerSuppressionChallenge,
    });
  };

  const gererTri = (colonne) => {
    if (enTrainDeSauvegarder || !permissions.lecture) return;
    if (triCol === colonne) setTriOrdre(triOrdre === 'asc' ? 'desc' : 'asc');
    else {
      setTriCol(colonne);
      setTriOrdre('asc');
    }
  };

  const rendreFlecheTri = (colonne) =>
    triCol !== colonne ? (
      <span className="text-slate-400">↕</span>
    ) : (
      <span className="text-orange-600">{triOrdre === 'asc' ? '↑' : '↓'}</span>
    );

  const challengesFiltres = useMemo(() => {
    if (!permissions.lecture) return [];
    return challenges
      .filter((c) => (c.nom_challenge || '').toLowerCase().includes(recherche.toLowerCase()))
      .sort((a, b) => {
        let valA = a[triCol] || '';
        let valB = b[triCol] || '';
        if (typeof valA === 'string') valA = valA.toLowerCase();
        if (typeof valB === 'string') valB = valB.toLowerCase();
        if (valA < valB) return triOrdre === 'asc' ? -1 : 1;
        if (valA > valB) return triOrdre === 'asc' ? 1 : -1;
        return 0;
      });
  }, [challenges, recherche, triCol, triOrdre, permissions.lecture]);

  const challengesAffiches = challengesFiltres.slice(0, limiteChallenges);
  const rolesDisponiblesModule = rolesList.length > 0 ? rolesList : rolesDefautModuleActuel;

  const obtenirRoleEmploye = (emp) => {
    if (emp._role_resolu) return normaliserTexteRole(emp._role_resolu);
    const cleRole = emp.id_role || emp.role_id;
    if (cleRole) {
      const rMatch = rolesCatalog.find((r) => String(r.id) === String(cleRole));
      if (rMatch) return normaliserTexteRole(rMatch.nom_role || rMatch.role);
    }
    return normaliserTexteRole(
      emp.nom_role || emp.role || emp.fonction || emp.poste || emp.statut || emp.type_collaborateur
    );
  };

  const correspondAuModuleEmploye = (emp) => {
    const mods = Array.isArray(emp._modules_resolus) ? emp._modules_resolus : [];
    if (mods.length === 0) return true;
    return mods.includes(moduleActuel);
  };

  const roleCorrespondAuStatutClique = (roleEmp, statutCible) => {
    const r = normaliserTexteRole(roleEmp);
    const s = normaliserTexteRole(statutCible);
    if (!r || !s) return false;
    return r === s;
  };

  const employesModuleCourant = employesList.filter((emp) => correspondAuModuleEmploye(emp));

  const employesDuStatutClique = statutSelectionnePourAffichage
    ? employesModuleCourant.filter((emp) =>
        roleCorrespondAuStatutClique(obtenirRoleEmploye(emp), statutSelectionnePourAffichage)
      )
    : [];

  const employesAffichablesSelection = statutSelectionnePourAffichage
    ? employesDuStatutClique
    : employesModuleCourant.filter((emp) => {
        if (nouveauChallenge.statuts_concernes.length > 0) {
          return nouveauChallenge.statuts_concernes.some((st) =>
            roleCorrespondAuStatutClique(obtenirRoleEmploye(emp), st)
          );
        }
        return true;
      });

  const basculerSelectionTousEmployesDuRole = (listeCible) => {
    const idsCibles = listeCible.map((e, i) => String(e.id ?? `${obtenirNomEmploye(e)}_${i}`));
    const tousCoches =
      idsCibles.length > 0 && idsCibles.every((id) => nouveauChallenge.employes_concernes.includes(id));
    if (tousCoches) {
      setNouveauChallenge({
        ...nouveauChallenge,
        employes_concernes: nouveauChallenge.employes_concernes.filter(
          (id) => !idsCibles.includes(id)
        ),
      });
    } else {
      const fusion = [...new Set([...nouveauChallenge.employes_concernes, ...idsCibles])];
      setNouveauChallenge({
        ...nouveauChallenge,
        employes_concernes: fusion,
      });
    }
  };

  const intervallesForm = normaliserIntervalles(nouveauChallenge.intervalles_journaliers);
  const primesForm = normaliserPrimesExceptionnelles(nouveauChallenge.primes_exceptionnelles);
  const intervallesSimForm = normaliserIntervalles(intervallesSimulation);
  const primesSimForm = normaliserPrimesExceptionnelles(primesSimulation);

  const peutEnregistrerFormulaire =
    (challengeEnEdition && permissions.modification) || (!challengeEnEdition && permissions.creation);

  return (
    <div className="space-y-2.5 text-[11px] font-sans">
      {modalNotification && (
        <div className="fixed inset-0 bg-slate-900/65 backdrop-blur-xs flex items-center justify-center z-60 p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-sm overflow-hidden p-5 space-y-4 text-center">
            <div
              className={`mx-auto flex items-center justify-center h-12 w-12 rounded-full text-xl font-black ${
                modalNotification.type === 'erreur'
                  ? 'bg-rose-100 text-rose-600'
                  : modalNotification.type === 'succes'
                    ? 'bg-emerald-100 text-emerald-600'
                    : 'bg-sky-100 text-sky-600'
              }`}
            >
              {modalNotification.type === 'erreur'
                ? '⚠️'
                : modalNotification.type === 'succes'
                  ? '✅'
                  : 'ℹ️'}
            </div>
            <div className="space-y-1">
              <h3 className="font-black text-slate-900 text-sm uppercase">{modalNotification.titre}</h3>
              <p className="text-slate-600 font-medium text-xs leading-relaxed break-words">
                {modalNotification.message}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setModalNotification(null)}
              className={`w-full py-2.5 px-4 text-white font-black text-xs uppercase rounded-xl transition shadow-md cursor-pointer ${
                modalNotification.type === 'erreur'
                  ? 'bg-rose-600 hover:bg-rose-700'
                  : modalNotification.type === 'succes'
                    ? 'bg-emerald-600 hover:bg-emerald-700'
                    : 'bg-orange-600 hover:bg-orange-700'
              }`}
            >
              OK
            </button>
          </div>
        </div>
      )}

      {modalConfirmation && (
        <div className="fixed inset-0 bg-slate-900/65 backdrop-blur-xs flex items-center justify-center z-60 p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-sm overflow-hidden p-5 space-y-4 text-center">
            <div className="mx-auto flex items-center justify-center h-12 w-12 rounded-full bg-amber-100 text-amber-600 text-xl font-black">
              ❓
            </div>
            <div className="space-y-1">
              <h3 className="font-black text-slate-900 text-sm uppercase">
                {modalConfirmation.titre}
              </h3>
              <p className="text-slate-600 font-medium text-xs leading-relaxed">
                {modalConfirmation.message}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setModalConfirmation(null)}
                className="py-2.5 px-4 bg-slate-200 hover:bg-slate-300 text-slate-800 font-black text-xs uppercase rounded-xl transition cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={modalConfirmation.onConfirm}
                className="py-2.5 px-4 bg-rose-600 hover:bg-rose-700 text-white font-black text-xs uppercase rounded-xl transition shadow-md cursor-pointer"
              >
                Confirmer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODALE : LISTE DES CHALLENGES EN COURS ET DÉTAILS */}
      {modalListeChallengesEnCours && permissions.lecture && (
        <div className="fixed inset-0 bg-slate-900/70 backdrop-blur-xs flex items-center justify-center z-50 p-3 sm:p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-emerald-300 w-full max-w-3xl max-h-[88vh] overflow-y-auto p-4 sm:p-5 space-y-3.5">
            <div className="flex justify-between items-center border-b border-slate-200 pb-2.5">
              <div>
                <h4 className="font-black text-slate-900 uppercase text-xs sm:text-sm">
                  📋 Challenges en Cours [{moduleActuel}] ({challengesEnCours.length})
                </h4>
                <p className="text-[10px] text-slate-500">
                  Sélectionnez un challenge pour consulter son état actualisé
                  {permissions.modification ? ' ou modifier sa configuration.' : '.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalListeChallengesEnCours(false)}
                className="bg-slate-200 hover:bg-slate-300 text-slate-800 font-black px-3 py-1 rounded-xl text-[10px] uppercase cursor-pointer"
              >
                ✕ Fermer
              </button>
            </div>

            {challengesEnCours.length === 0 ? (
              <div className="p-6 text-center bg-slate-50 border border-slate-200 rounded-xl text-slate-500 font-bold text-xs">
                Aucun challenge actif à la date du {formaterDateAffichage(dateDuJourStr)}.
              </div>
            ) : (
              <div className="space-y-2.5">
                {challengesEnCours.map((item) => {
                  const tranchesItem = normaliserIntervalles(item.intervalles_journaliers);
                  const primesItem = normaliserPrimesExceptionnelles(item.primes_exceptionnelles);
                  return (
                    <div
                      key={item.id}
                      className="bg-slate-50 hover:bg-emerald-50/40 border border-slate-200 rounded-xl p-3 flex flex-wrap justify-between items-center gap-3 transition"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-black text-slate-900 uppercase text-xs">
                            🏆 {item.nom_challenge}
                          </span>
                          <span className="bg-emerald-100 text-emerald-800 border border-emerald-300 px-2 py-0.5 rounded-full font-black text-[9px] uppercase">
                            En cours
                          </span>
                        </div>
                        <div className="text-[10px] text-slate-600 font-semibold flex flex-wrap gap-x-3 gap-y-0.5">
                          <span>
                            Période :{' '}
                            <strong className="font-mono text-slate-800">
                              {formaterDateAffichage(item.date_debut)} →{' '}
                              {formaterDateAffichage(item.date_fin)}
                            </strong>
                          </span>
                          <span>
                            Rémunération :{' '}
                            <strong className="text-emerald-700">
                              {item.type_commission === 'INTERVALLES_JOUR'
                                ? `${tranchesItem.length} paliers / jour`
                                : `${item.valeur_commission} ${
                                    item.type_commission === 'POURCENTAGE' ? '%' : 'F CFA'
                                  }`}
                            </strong>
                          </span>
                          <span>
                            Primes cumul :{' '}
                            <strong className="text-purple-700">{primesItem.length}</strong>
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setModalListeChallengesEnCours(false);
                            ouvrirEtatChallengeActualise(item);
                          }}
                          className="bg-emerald-600 hover:bg-emerald-700 text-white font-black px-3 py-1.5 rounded-lg text-[10px] uppercase cursor-pointer shadow-2xs"
                        >
                          📊 Détails & État
                        </button>
                        {permissions.modification && (
                          <button
                            type="button"
                            onClick={() => {
                              setModalListeChallengesEnCours(false);
                              ouvrirEdition(item);
                            }}
                            className="bg-slate-200 hover:bg-slate-300 text-slate-800 font-black px-2.5 py-1.5 rounded-lg text-[10px] uppercase cursor-pointer"
                          >
                            ✏️ Éditer
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODALE : ÉTAT ACTUALISÉ DU CHALLENGE */}
      {challengeEtatActuel && permissions.lecture && (
        <div className="fixed inset-0 bg-slate-900/70 backdrop-blur-xs flex items-center justify-center z-50 p-2.5 sm:p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-emerald-400 w-full max-w-4xl max-h-[92vh] overflow-y-auto p-3.5 sm:p-5 space-y-3.5">
            <div className="flex flex-wrap justify-between items-start gap-2 border-b border-slate-200 pb-2.5">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="bg-emerald-100 text-emerald-900 border border-emerald-300 px-2 py-0.5 rounded-full font-black text-[9px] uppercase">
                    ⚡ ÉTAT ACTUALISÉ TEMPS RÉEL
                  </span>
                  <span className="font-mono text-[10px] font-bold text-slate-600">
                    Période : {formaterDateAffichage(challengeEtatActuel.date_debut)} →{' '}
                    {formaterDateAffichage(challengeEtatActuel.date_fin)}
                  </span>
                </div>
                <h4 className="font-black text-slate-900 uppercase text-sm">
                  🏆 {challengeEtatActuel.nom_challenge}
                </h4>
              </div>

              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  type="button"
                  onClick={imprimerEtatActualiseProfessionnel}
                  className="bg-slate-900 hover:bg-slate-800 text-white font-black px-3 py-1.5 rounded-xl text-[10px] uppercase cursor-pointer flex items-center gap-1 shadow-xs"
                  title="Imprimer l'état professionnel actualisé des livreurs"
                >
                  <span>🖨️</span>
                  <span>Imprimer</span>
                </button>
                <button
                  type="button"
                  disabled={chargementCommandesChallenge}
                  onClick={() => synchroniserCommandesLivraisonTempsReel(false)}
                  className="bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-black px-3 py-1.5 rounded-xl text-[10px] uppercase cursor-pointer flex items-center gap-1 shadow-xs"
                >
                  <span>{chargementCommandesChallenge ? '⏳' : '🔄'}</span>
                  <span>Actualiser</span>
                </button>
                <button
                  type="button"
                  onClick={() => setChallengeEtatActuel(null)}
                  className="bg-slate-200 hover:bg-slate-300 text-slate-800 font-black px-3 py-1.5 rounded-xl text-[10px] uppercase cursor-pointer"
                >
                  ✕ Fermer
                </button>
              </div>
            </div>

            {/* Filtre rapide par livreur + synthèse cumul période & primes exceptionnelles */}
            <div className="flex flex-wrap justify-between items-center gap-2 bg-slate-50 p-2.5 rounded-xl border border-slate-200">
              <div className="flex items-center gap-2 flex-wrap">
                <label className="font-black text-[9.5px] uppercase text-slate-700">
                  Filtrer livreur :
                </label>
                <select
                  value={filtreLivreurEtat}
                  onChange={(e) => setFiltreLivreurEtat(e.target.value)}
                  className="bg-white border border-slate-300 rounded-lg px-2.5 py-1 font-extrabold text-xs text-slate-900 uppercase cursor-pointer"
                >
                  <option value="TOUS">
                    Tous les livreurs ({etatChallengeCalcule.livreursDisponibles.length})
                  </option>
                  {etatChallengeCalcule.livreursDisponibles.map((liv) => (
                    <option key={liv} value={liv}>
                      {liv}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 text-[10px] font-black">
                <span className="text-slate-600">
                  Lignes :{' '}
                  <strong className="text-slate-900 font-mono">
                    {etatChallengeCalcule.lignesFiltrees.length}
                  </strong>{' '}
                  ({etatChallengeCalcule.totalCommandesPeriode} cmd)
                </span>
                <span className="text-blue-800">
                  Cumul frais :{' '}
                  <strong className="font-mono">
                    {etatChallengeCalcule.totalFraisPeriode.toLocaleString('fr-FR')} F
                  </strong>
                </span>
                <span className="text-emerald-800 bg-emerald-100 border border-emerald-300 px-2 py-0.5 rounded-lg">
                  Standard :{' '}
                  <strong className="font-mono">
                    {etatChallengeCalcule.totalSalairePeriode.toLocaleString('fr-FR')} F
                  </strong>
                </span>
                <span className="text-purple-900 bg-purple-100 border border-purple-300 px-2 py-0.5 rounded-lg">
                  Primes exc. :{' '}
                  <strong className="font-mono">
                    {etatChallengeCalcule.totalPrimesExceptionnelles.toLocaleString('fr-FR')} F
                  </strong>
                </span>
                <span className="text-amber-950 bg-amber-200 border border-amber-400 px-2 py-0.5 rounded-lg">
                  Total :{' '}
                  <strong className="font-mono">
                    {etatChallengeCalcule.totalGeneralPeriode.toLocaleString('fr-FR')} F
                  </strong>
                </span>
              </div>
            </div>

            {/* Tableau principal */}
            <div className="overflow-x-auto border border-slate-200 rounded-xl shadow-2xs">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-slate-900 text-white uppercase text-[9.5px] font-black">
                  <tr>
                    <th className="p-2.5">1. Date</th>
                    <th className="p-2.5">2. Nom du livreur</th>
                    <th className="p-2.5 text-right">3. Montant des frais de livraison</th>
                    <th className="p-2.5 text-right">4. Montant du salaire</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-[11px]">
                  {etatChallengeCalcule.lignesFiltrees.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="p-6 text-center text-slate-400 font-bold italic">
                        Aucune commande de livraison trouvée sur la période sélectionnée pour ce challenge.
                      </td>
                    </tr>
                  ) : (
                    etatChallengeCalcule.lignesFiltrees.map((ligne) => (
                      <tr key={ligne.id} className="hover:bg-emerald-50/50 transition">
                        <td className="p-2.5 font-mono font-bold text-slate-800 whitespace-nowrap">
                          {formaterDateAffichage(ligne.date)}
                        </td>
                        <td className="p-2.5 font-black text-blue-800 uppercase">
                          <div>🛵 {ligne.livreur}</div>
                          <div className="text-[9px] font-bold text-slate-500 normal-case">
                            {ligne.nbCommandes} commande(s) • {ligne.palier}
                          </div>
                        </td>
                        <td className="p-2.5 text-right font-mono whitespace-nowrap">
                          <div className="font-extrabold text-slate-900">
                            {Number(ligne.montantFrais || 0).toLocaleString('fr-FR')} F
                          </div>
                          <div className="text-[9px] font-bold text-blue-700">
                            Cumul frais : {Number(ligne.cumulFraisLivreur || 0).toLocaleString('fr-FR')} F
                          </div>
                        </td>
                        <td className="p-2.5 text-right font-mono whitespace-nowrap">
                          <div className="font-black text-emerald-700 text-xs">
                            {Number(ligne.montantSalaire || 0).toLocaleString('fr-FR')} F
                          </div>
                          <div className="text-[9px] font-bold text-emerald-900 bg-emerald-50 inline-block px-1.5 py-0.2 rounded border border-emerald-200 mt-0.5">
                            Cumul : {Number(ligne.cumulSalaireLivreur || 0).toLocaleString('fr-FR')} F
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
                {etatChallengeCalcule.lignesFiltrees.length > 0 && (
                  <tfoot className="bg-emerald-950 text-white font-black text-xs">
                    <tr>
                      <td colSpan={2} className="p-2.5 uppercase">
                        TOTAL PÉRIODE ({etatChallengeCalcule.lignesFiltrees.length} journée(s))
                      </td>
                      <td className="p-2.5 text-right font-mono text-amber-300">
                        {etatChallengeCalcule.totalFraisPeriode.toLocaleString('fr-FR')} F
                      </td>
                      <td className="p-2.5 text-right font-mono text-emerald-300">
                        {etatChallengeCalcule.totalSalairePeriode.toLocaleString('fr-FR')} F
                        {etatChallengeCalcule.totalPrimesExceptionnelles > 0 && (
                          <span className="block text-[10px] text-purple-300">
                            + {etatChallengeCalcule.totalPrimesExceptionnelles.toLocaleString('fr-FR')} F
                            primes exc. = {etatChallengeCalcule.totalGeneralPeriode.toLocaleString('fr-FR')} F
                          </span>
                        )}
                      </td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>

            {/* Récapitulatif consolidé par livreur sur la période */}
            {etatChallengeCalcule.resumeFiltre.length > 0 && (
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2">
                <span className="block font-black text-[10px] uppercase text-slate-800">
                  📌 Récapitulatif global par livreur (Prime exceptionnelle selon cumul global des frais)
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                  {etatChallengeCalcule.resumeFiltre.map((res) => (
                    <div
                      key={res.livreur}
                      className="bg-white border border-slate-200 rounded-xl p-2.5 space-y-1 shadow-2xs"
                    >
                      <div className="flex justify-between items-center border-b border-slate-100 pb-1">
                        <span className="font-black text-blue-800 uppercase text-[10.5px] truncate">
                          🛵 {res.livreur}
                        </span>
                        <span className="text-[9px] font-bold bg-slate-100 text-slate-700 px-1.5 py-0.2 rounded">
                          {res.joursActifs} j
                        </span>
                      </div>
                      <div className="flex justify-between text-[10px]">
                        <span className="text-slate-500 font-bold">Cumul global frais :</span>
                        <span className="font-mono font-extrabold text-slate-900">
                          {res.totalFrais.toLocaleString('fr-FR')} F
                        </span>
                      </div>
                      <div className="flex justify-between text-[10px]">
                        <span className="text-emerald-800 font-bold">Rémunération standard :</span>
                        <span className="font-mono font-black text-emerald-700">
                          {res.cumulSalaire.toLocaleString('fr-FR')} F
                        </span>
                      </div>
                      <div className="flex justify-between text-[10px]">
                        <span className="text-purple-800 font-bold">Prime exceptionnelle :</span>
                        <span className="font-mono font-black text-purple-700">
                          +{Number(res.primeExceptionnelle || 0).toLocaleString('fr-FR')} F
                        </span>
                      </div>
                      <div className="text-[8.5px] text-slate-500 italic truncate">
                        {res.libellePrime}
                      </div>
                      <div className="flex justify-between text-[10.5px] pt-0.5 border-t border-slate-100">
                        <span className="text-amber-950 font-black">Total à verser :</span>
                        <span className="font-mono font-black text-amber-800">
                          {Number(res.totalGeneral || 0).toLocaleString('fr-FR')} F
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {modalSimulationOuverte && (
        <div className="fixed inset-0 bg-slate-900/65 backdrop-blur-xs flex items-center justify-center z-50 p-3 sm:p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-amber-300 w-full max-w-2xl max-h-[90vh] overflow-y-auto p-4 sm:p-5 space-y-3.5">
            <div className="flex justify-between items-center border-b border-amber-200 pb-2.5">
              <div>
                <h4 className="font-black text-amber-900 uppercase text-xs sm:text-sm">
                  📊 Simulateur de Rémunération & Primes [{moduleActuel}]
                </h4>
                <p className="text-[10px] text-slate-500">
                  Rémunération standard par jour/course + prime exceptionnelle sur le cumul global.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalSimulationOuverte(false)}
                className="text-slate-400 hover:text-slate-700 font-black text-sm px-2 py-1 cursor-pointer"
              >
                ✖
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block font-bold mb-1 text-[9.5px] text-slate-600 uppercase">
                  Mode de Calcul Standard
                </label>
                <select
                  value={modeSimulation}
                  onChange={(e) => setModeSimulation(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 font-bold text-xs text-slate-800 cursor-pointer"
                >
                  <option value="INTERVALLES_JOUR">Grille d&apos;intervalles / Jour (F)</option>
                  <option value="POURCENTAGE">Pourcentage (%)</option>
                  <option value="MONTANT">Montant fixe par course (F)</option>
                </select>
              </div>

              <div>
                <label className="block font-bold mb-1 text-[9.5px] text-slate-600 uppercase">
                  Période de Simulation
                </label>
                <div className="flex items-center gap-1 bg-amber-50 border border-amber-300 rounded-lg p-1">
                  <button
                    type="button"
                    onClick={() => setPeriodeSimulation('JOUR')}
                    className={`flex-1 py-1 rounded font-black text-[9.5px] cursor-pointer ${
                      periodeSimulation === 'JOUR' ? 'bg-amber-600 text-white' : 'text-slate-700'
                    }`}
                  >
                    Jour
                  </button>
                  <button
                    type="button"
                    onClick={() => setPeriodeSimulation('SEMAINE')}
                    className={`flex-1 py-1 rounded font-black text-[9.5px] cursor-pointer ${
                      periodeSimulation === 'SEMAINE' ? 'bg-amber-600 text-white' : 'text-slate-700'
                    }`}
                  >
                    Semaine (7j)
                  </button>
                  <button
                    type="button"
                    onClick={() => setPeriodeSimulation('MOIS')}
                    className={`flex-1 py-1 rounded font-black text-[9.5px] cursor-pointer ${
                      periodeSimulation === 'MOIS' ? 'bg-amber-600 text-white' : 'text-slate-700'
                    }`}
                  >
                    Mois (26j)
                  </button>
                  <button
                    type="button"
                    onClick={() => setPeriodeSimulation('PERSONNALISE')}
                    className={`flex-1 py-1 rounded font-black text-[9.5px] cursor-pointer ${
                      periodeSimulation === 'PERSONNALISE' ? 'bg-amber-600 text-white' : 'text-slate-700'
                    }`}
                  >
                    Perso
                  </button>
                </div>
              </div>
            </div>

            {periodeSimulation === 'PERSONNALISE' && (
              <div className="flex items-center gap-2 bg-slate-50 p-2 rounded-lg border text-xs">
                <span className="font-bold text-slate-700">Nombre de jours :</span>
                <input
                  type="number"
                  min="1"
                  value={nbJoursPerso}
                  onFocus={(e) => e.target.select()}
                  onChange={(e) => setNbJoursPerso(e.target.value)}
                  className="w-24 bg-white border rounded p-1 font-bold text-slate-900"
                />
              </div>
            )}

            {modeSimulation === 'INTERVALLES_JOUR' ? (
              <div className="space-y-2.5 bg-emerald-50/70 border border-emerald-200 rounded-xl p-3">
                <div className="flex justify-between items-center gap-2">
                  <span className="font-black text-emerald-950 uppercase text-[10px]">
                    📐 Paliers Journaliers testés (Standard)
                  </span>
                  <button
                    type="button"
                    onClick={() => ajouterIntervalleJournalier('SIM')}
                    className="bg-emerald-700 hover:bg-emerald-800 text-white font-black px-2.5 py-1 rounded text-[10px] cursor-pointer"
                  >
                    + Ajouter un intervalle
                  </button>
                </div>

                <div className="space-y-1.5">
                  {intervallesSimForm.map((tranche, index) => (
                    <div
                      key={tranche.id}
                      className="grid grid-cols-12 gap-1.5 items-center bg-white p-1.5 rounded-lg border border-emerald-200 text-[10px]"
                    >
                      <div className="col-span-2 font-black text-slate-700">Palier {index + 1}</div>
                      <div className="col-span-3">
                        <label className="block text-[8px] font-bold text-slate-500">Min / j (F)</label>
                        <input
                          type="number"
                          min="0"
                          value={tranche.min}
                          onFocus={(e) => e.target.select()}
                          onChange={(e) =>
                            modifierIntervalleJournalier(tranche.id, 'min', e.target.value, 'SIM')
                          }
                          className="w-full border rounded px-1.5 py-1 font-bold text-slate-900"
                        />
                      </div>
                      <div className="col-span-3">
                        <label className="block text-[8px] font-bold text-slate-500">Max / j (F)</label>
                        <input
                          type="number"
                          min="0"
                          placeholder="Illimité"
                          value={tranche.max}
                          onFocus={(e) => e.target.select()}
                          onChange={(e) =>
                            modifierIntervalleJournalier(tranche.id, 'max', e.target.value, 'SIM')
                          }
                          className="w-full border rounded px-1.5 py-1 font-bold text-slate-900"
                        />
                      </div>
                      <div className="col-span-3">
                        <label className="block text-[8px] font-bold text-emerald-700">
                          Salaire / j (F)
                        </label>
                        <input
                          type="number"
                          min="0"
                          value={tranche.salaire_journalier}
                          onFocus={(e) => e.target.select()}
                          onChange={(e) =>
                            modifierIntervalleJournalier(
                              tranche.id,
                              'salaire_journalier',
                              e.target.value,
                              'SIM'
                            )
                          }
                          className="w-full border border-emerald-300 rounded px-1.5 py-1 font-black text-emerald-800"
                        />
                      </div>
                      <div className="col-span-1 text-right pt-3">
                        <button
                          type="button"
                          disabled={intervallesSimForm.length <= 1}
                          onClick={() => supprimerIntervalleJournalier(tranche.id, 'SIM')}
                          className="text-rose-600 hover:text-rose-800 disabled:opacity-30 font-black cursor-pointer"
                        >
                          ✕
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                  <div>
                    <label className="block text-[9px] text-slate-600 font-bold">
                      Frais Réalisés / Jour (F)
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={fraisJournalierTest}
                      onFocus={(e) => e.target.select()}
                      onChange={(e) => setFraisJournalierTest(e.target.value)}
                      className="w-full bg-white border border-amber-300 rounded-lg p-2 font-bold text-xs text-slate-900"
                    />
                  </div>
                  <div className="bg-white border border-amber-200 rounded-lg p-2">
                    <span className="block text-[8.5px] text-slate-500 font-bold uppercase">
                      Palier Détecté
                    </span>
                    <span
                      className={`font-black text-xs ${
                        resultatTrancheJour.eligible ? 'text-emerald-700' : 'text-rose-600'
                      }`}
                    >
                      {resultatTrancheJour.eligible
                        ? `${Number(resultatTrancheJour.tranche.min).toLocaleString()} F – ${
                            resultatTrancheJour.tranche.max === ''
                              ? '∞'
                              : `${Number(resultatTrancheJour.tranche.max).toLocaleString()} F`
                          }`
                        : 'Hors grille (0 F)'}
                    </span>
                  </div>
                  <div className="bg-amber-50 border border-amber-300 rounded-lg p-2 text-right">
                    <span className="block text-[8.5px] text-amber-900 uppercase font-extrabold">
                      Standard ({periodeSimulation === 'JOUR' ? '1 Jour' : `${nombreJours} Jours`})
                    </span>
                    <span className="font-black text-emerald-700 text-sm">
                      {calculerSimulationCommission().toLocaleString()} F CFA
                    </span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 bg-amber-50/70 border border-amber-200 rounded-xl p-3">
                <div>
                  <label className="block text-[9px] text-slate-600 font-bold">
                    Valeur ({modeSimulation === 'POURCENTAGE' ? '%' : 'F'})
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={valeurSimFixe}
                    onFocus={(e) => e.target.select()}
                    onChange={(e) => setValeurSimFixe(e.target.value)}
                    className="w-full bg-white border rounded-lg p-1.5 font-bold text-xs text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-[9px] text-slate-600 font-bold">
                    Frais Moyen (F)
                  </label>
                  <input
                    type="number"
                    value={fraisMoyen}
                    onFocus={(e) => e.target.select()}
                    onChange={(e) => setFraisMoyen(e.target.value)}
                    className="w-full bg-white border rounded-lg p-1.5 font-bold text-xs text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-[9px] text-slate-600 font-bold">
                    Volume ({periodeSimulation === 'JOUR' ? 'Jour' : 'Total'})
                  </label>
                  <input
                    type="number"
                    value={volumeCourses}
                    onFocus={(e) => e.target.select()}
                    onChange={(e) => setVolumeCourses(e.target.value)}
                    className="w-full bg-white border rounded-lg p-1.5 font-bold text-xs text-slate-900"
                  />
                </div>
                <div className="bg-white border border-amber-300 rounded-lg p-1.5 text-right">
                  <span className="block text-[8.5px] text-slate-500 uppercase font-bold">
                    Commission Estimée
                  </span>
                  <span className="font-black text-emerald-700 text-xs">
                    {calculerSimulationCommission().toLocaleString()} F CFA
                  </span>
                </div>
              </div>
            )}

            <div className="space-y-2 bg-purple-50/70 border border-purple-200 rounded-xl p-3">
              <div className="flex justify-between items-center gap-2">
                <span className="font-black text-purple-950 uppercase text-[10px]">
                  🌟 Primes Exceptionnelles sur Cumul Global (Frais / CA cumulé)
                </span>
                <button
                  type="button"
                  onClick={() => ajouterPrimeExceptionnelle('SIM')}
                  className="bg-purple-700 hover:bg-purple-800 text-white font-black px-2.5 py-1 rounded text-[10px] cursor-pointer"
                >
                  + Ajouter une prime
                </button>
              </div>

              <div className="space-y-1.5">
                {primesSimForm.map((p, idx) => (
                  <div
                    key={p.id}
                    className="grid grid-cols-12 gap-1.5 items-center bg-white p-1.5 rounded-lg border border-purple-200 text-[10px]"
                  >
                    <div className="col-span-2 font-black text-purple-900">Prime {idx + 1}</div>
                    <div className="col-span-3">
                      <label className="block text-[8px] font-bold text-slate-500">Cumul Min (F)</label>
                      <input
                        type="number"
                        min="0"
                        value={p.cumul_min}
                        onFocus={(e) => e.target.select()}
                        onChange={(e) =>
                          modifierPrimeExceptionnelle(p.id, 'cumul_min', e.target.value, 'SIM')
                        }
                        className="w-full border rounded px-1.5 py-1 font-bold text-slate-900"
                      />
                    </div>
                    <div className="col-span-3">
                      <label className="block text-[8px] font-bold text-slate-500">Cumul Max (F)</label>
                      <input
                        type="number"
                        min="0"
                        placeholder="Illimité"
                        value={p.cumul_max}
                        onFocus={(e) => e.target.select()}
                        onChange={(e) =>
                          modifierPrimeExceptionnelle(p.id, 'cumul_max', e.target.value, 'SIM')
                        }
                        className="w-full border rounded px-1.5 py-1 font-bold text-slate-900"
                      />
                    </div>
                    <div className="col-span-3">
                      <label className="block text-[8px] font-bold text-purple-700">Prime (F)</label>
                      <input
                        type="number"
                        min="0"
                        value={p.prime}
                        onFocus={(e) => e.target.select()}
                        onChange={(e) =>
                          modifierPrimeExceptionnelle(p.id, 'prime', e.target.value, 'SIM')
                        }
                        className="w-full border border-purple-300 rounded px-1.5 py-1 font-black text-purple-800"
                      />
                    </div>
                    <div className="col-span-1 text-right pt-3">
                      <button
                        type="button"
                        onClick={() => supprimerPrimeExceptionnelle(p.id, 'SIM')}
                        className="text-rose-600 hover:text-rose-800 font-black cursor-pointer"
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                <div>
                  <label className="block text-[9px] text-slate-600 font-bold">
                    Cumul Global Réalisé Testé (F)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={cumulGlobalTest}
                    onFocus={(e) => e.target.select()}
                    onChange={(e) => setCumulGlobalTest(e.target.value)}
                    className="w-full bg-white border border-purple-300 rounded-lg p-2 font-bold text-xs text-slate-900"
                  />
                </div>
                <div className="bg-white border border-purple-300 rounded-lg p-2 text-right">
                  <span className="block text-[8.5px] text-purple-900 uppercase font-extrabold">
                    Prime Exceptionnelle Détectée
                  </span>
                  <span className="font-black text-purple-700 text-sm">
                    +{resultatPrimeSimulation.prime.toLocaleString()} F CFA
                  </span>
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t">
              <button
                type="button"
                onClick={() => setModalSimulationOuverte(false)}
                className="px-4 py-2 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-800 font-black text-xs uppercase cursor-pointer"
              >
                Fermer
              </button>
              {modalChallengeOuverte && peutEnregistrerFormulaire && (
                <button
                  type="button"
                  onClick={appliquerSimulationAuChallenge}
                  className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-black text-xs uppercase shadow-sm cursor-pointer"
                >
                  Appliquer au Challenge
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {modalChallengeOuverte && peutEnregistrerFormulaire && (
        <div className="fixed inset-0 bg-slate-900/65 backdrop-blur-xs flex items-center justify-center z-50 p-3 sm:p-4">
          <form
            onSubmit={enregistrerChallenge}
            className="bg-white border border-orange-500/50 p-4 sm:p-5 rounded-2xl space-y-3.5 shadow-2xl w-full max-w-3xl max-h-[92vh] overflow-y-auto"
          >
            <div className="flex justify-between items-center border-b pb-2">
              <h4 className="font-black text-orange-600 uppercase text-xs sm:text-sm">
                {challengeEnEdition
                  ? '✏️ Édition du Challenge Commercial'
                  : '➕ Nouveau Challenge Commercial'}
              </h4>
              <button
                type="button"
                disabled={enTrainDeSauvegarder}
                onClick={fermerModaleChallenge}
                className="text-slate-400 hover:text-slate-700 font-black text-sm px-2 py-1 cursor-pointer"
              >
                ✖
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block font-semibold mb-0.5 text-[9.5px] text-slate-500">
                  Nom du Challenge *
                </label>
                <input
                  type="text"
                  required
                  disabled={enTrainDeSauvegarder}
                  value={nouveauChallenge.nom_challenge}
                  onFocus={(e) => e.target.select()}
                  onChange={(e) =>
                    setNouveauChallenge({
                      ...nouveauChallenge,
                      nom_challenge: e.target.value.toUpperCase(),
                    })
                  }
                  placeholder="EX: SALAIRE JOURNALIER LIVREUR"
                  className="w-full bg-slate-50 border rounded-lg p-2 font-extrabold uppercase text-xs text-slate-800"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-center">
                <div>
                  <label className="block font-semibold mb-0.5 text-[9.5px] text-slate-500">
                    Mode de Rémunération Standard *
                  </label>
                  <select
                    value={nouveauChallenge.type_commission}
                    disabled={enTrainDeSauvegarder}
                    onChange={(e) =>
                      setNouveauChallenge({ ...nouveauChallenge, type_commission: e.target.value })
                    }
                    className="w-full bg-slate-50 border rounded-lg p-2 font-bold text-xs text-slate-800 cursor-pointer"
                  >
                    <option value="INTERVALLES_JOUR">Grille d&apos;intervalles / Jour (F)</option>
                    <option value="POURCENTAGE">Pourcentage (%)</option>
                    <option value="MONTANT">Montant fixe par course (F)</option>
                  </select>
                </div>

                {nouveauChallenge.type_commission === 'INTERVALLES_JOUR' ? (
                  <div>
                    <label className="block font-semibold mb-0.5 text-[9.5px] text-slate-500">
                      Plancher 1er Palier
                    </label>
                    <div className="w-full bg-slate-50 border rounded-lg p-2 font-mono font-bold text-xs text-slate-800">
                      Dès {Number(intervallesForm[0]?.min || 0).toLocaleString()} F / jour
                    </div>
                  </div>
                ) : (
                  <div>
                    <label className="block font-semibold mb-0.5 text-[9.5px] text-slate-500">
                      Valeur *
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      required
                      disabled={enTrainDeSauvegarder}
                      value={nouveauChallenge.valeur_commission}
                      onFocus={(e) => e.target.select()}
                      onChange={(e) =>
                        setNouveauChallenge({ ...nouveauChallenge, valeur_commission: e.target.value })
                      }
                      className="w-full bg-slate-50 border rounded-lg p-2 font-bold text-xs text-slate-800"
                    />
                  </div>
                )}

                <div>
                  <label className="block font-semibold mb-0.5 text-[9.5px] text-slate-500">
                    Application
                  </label>
                  <div className="w-full bg-emerald-50 border border-emerald-200 rounded-lg p-2 font-black text-[10px] text-emerald-700 truncate text-center">
                    🎯{' '}
                    {moduleActuel === 'LIVRAISON'
                      ? 'Frais de livraison (jour + cumul)'
                      : "Chiffre d'affaires"}
                  </div>
                </div>
              </div>

              {nouveauChallenge.type_commission === 'INTERVALLES_JOUR' && (
                <div className="bg-emerald-50/70 border border-emerald-300 rounded-xl p-3 space-y-2">
                  <div className="flex flex-wrap justify-between items-center gap-2">
                    <div>
                      <span className="font-extrabold text-emerald-950 uppercase text-[10px] block">
                        📐 Grille des Intervalles Journaliers (Frais de livraison réalisés / jour)
                      </span>
                      <span className="text-[9.5px] text-emerald-800">
                        En dessous du premier seuil (ex. &lt;{' '}
                        {Number(intervallesForm[0]?.min || 0).toLocaleString()} F) : <strong>0 F</strong>.
                        Laissez « Max » vide pour un palier ouvert.
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={enTrainDeSauvegarder}
                      onClick={() => ajouterIntervalleJournalier('FORM')}
                      className="bg-emerald-700 hover:bg-emerald-800 text-white font-black px-2.5 py-1.5 rounded-lg text-[10px] cursor-pointer shrink-0"
                    >
                      + Ajouter un intervalle
                    </button>
                  </div>

                  <div className="space-y-1.5">
                    {intervallesForm.map((tranche, index) => (
                      <div
                        key={tranche.id}
                        className="grid grid-cols-12 gap-1.5 items-center bg-white p-1.5 rounded-lg border border-emerald-200 text-[10px]"
                      >
                        <div className="col-span-2 font-black text-slate-700">Palier {index + 1}</div>
                        <div className="col-span-3">
                          <label className="block text-[8px] font-bold text-slate-500">
                            Frais Min / j (F)
                          </label>
                          <input
                            type="number"
                            min="0"
                            disabled={enTrainDeSauvegarder}
                            value={tranche.min}
                            onFocus={(e) => e.target.select()}
                            onChange={(e) =>
                              modifierIntervalleJournalier(tranche.id, 'min', e.target.value, 'FORM')
                            }
                            className="w-full border rounded px-1.5 py-1 font-bold text-slate-900"
                          />
                        </div>
                        <div className="col-span-3">
                          <label className="block text-[8px] font-bold text-slate-500">
                            Frais Max / j (F)
                          </label>
                          <input
                            type="number"
                            min="0"
                            placeholder="Illimité"
                            disabled={enTrainDeSauvegarder}
                            value={tranche.max}
                            onFocus={(e) => e.target.select()}
                            onChange={(e) =>
                              modifierIntervalleJournalier(tranche.id, 'max', e.target.value, 'FORM')
                            }
                            className="w-full border rounded px-1.5 py-1 font-bold text-slate-900"
                          />
                        </div>
                        <div className="col-span-3">
                          <label className="block text-[8px] font-bold text-emerald-700">
                            Salaire / Jour (F)
                          </label>
                          <input
                            type="number"
                            min="0"
                            disabled={enTrainDeSauvegarder}
                            value={tranche.salaire_journalier}
                            onFocus={(e) => e.target.select()}
                            onChange={(e) =>
                              modifierIntervalleJournalier(
                                tranche.id,
                                'salaire_journalier',
                                e.target.value,
                                'FORM'
                              )
                            }
                            className="w-full border border-emerald-300 rounded px-1.5 py-1 font-black text-emerald-800"
                          />
                        </div>
                        <div className="col-span-1 text-right pt-3">
                          <button
                            type="button"
                            disabled={enTrainDeSauvegarder || intervallesForm.length <= 1}
                            onClick={() => supprimerIntervalleJournalier(tranche.id, 'FORM')}
                            className="text-rose-600 hover:text-rose-800 disabled:opacity-30 font-black cursor-pointer"
                            title="Supprimer cet intervalle"
                          >
                            ✕
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="bg-purple-50/75 border border-purple-300 rounded-xl p-3 space-y-2">
                <div className="flex flex-wrap justify-between items-center gap-2">
                  <div>
                    <span className="font-extrabold text-purple-950 uppercase text-[10px] block">
                      🌟 Primes Exceptionnelles sur Cumul Global (Frais de livraison cumulés)
                    </span>
                    <span className="text-[9.5px] text-purple-800">
                      Liée au cumul global réalisé sur la période (ex. : cumul de{' '}
                      <strong>336 000</strong> à <strong>479 999 F</strong> →{' '}
                      <strong>25 000 F</strong> ; à partir de <strong>480 000 F</strong> →{' '}
                      <strong>35 000 F</strong>). Laissez « Cumul Max » vide pour « et plus ».
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={enTrainDeSauvegarder}
                    onClick={() => ajouterPrimeExceptionnelle('FORM')}
                    className="bg-purple-700 hover:bg-purple-800 text-white font-black px-2.5 py-1.5 rounded-lg text-[10px] cursor-pointer shrink-0"
                  >
                    + Ajouter une prime
                  </button>
                </div>

                {primesForm.length === 0 ? (
                  <p className="text-[10px] text-purple-800 italic">
                    Aucune prime exceptionnelle configurée. Cliquez sur « + Ajouter une prime » pour en définir.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {primesForm.map((primeItem, index) => (
                      <div
                        key={primeItem.id}
                        className="grid grid-cols-12 gap-1.5 items-center bg-white p-1.5 rounded-lg border border-purple-200 text-[10px]"
                      >
                        <div className="col-span-2 font-black text-purple-900">
                          Prime {index + 1}
                        </div>
                        <div className="col-span-3">
                          <label className="block text-[8px] font-bold text-slate-500">
                            Cumul Global Min (F)
                          </label>
                          <input
                            type="number"
                            min="0"
                            disabled={enTrainDeSauvegarder}
                            value={primeItem.cumul_min}
                            onFocus={(e) => e.target.select()}
                            onChange={(e) =>
                              modifierPrimeExceptionnelle(
                                primeItem.id,
                                'cumul_min',
                                e.target.value,
                                'FORM'
                              )
                            }
                            className="w-full border rounded px-1.5 py-1 font-bold text-slate-900"
                          />
                        </div>
                        <div className="col-span-3">
                          <label className="block text-[8px] font-bold text-slate-500">
                            Cumul Global Max (F)
                          </label>
                          <input
                            type="number"
                            min="0"
                            placeholder="Illimité"
                            disabled={enTrainDeSauvegarder}
                            value={primeItem.cumul_max}
                            onFocus={(e) => e.target.select()}
                            onChange={(e) =>
                              modifierPrimeExceptionnelle(
                                primeItem.id,
                                'cumul_max',
                                e.target.value,
                                'FORM'
                              )
                            }
                            className="w-full border rounded px-1.5 py-1 font-bold text-slate-900"
                          />
                        </div>
                        <div className="col-span-3">
                          <label className="block text-[8px] font-bold text-purple-700">
                            Montant Prime (F)
                          </label>
                          <input
                            type="number"
                            min="0"
                            disabled={enTrainDeSauvegarder}
                            value={primeItem.prime}
                            onFocus={(e) => e.target.select()}
                            onChange={(e) =>
                              modifierPrimeExceptionnelle(primeItem.id, 'prime', e.target.value, 'FORM')
                            }
                            className="w-full border border-purple-300 rounded px-1.5 py-1 font-black text-purple-800"
                          />
                        </div>
                        <div className="col-span-1 text-right pt-3">
                          <button
                            type="button"
                            disabled={enTrainDeSauvegarder}
                            onClick={() => supprimerPrimeExceptionnelle(primeItem.id, 'FORM')}
                            className="text-rose-600 hover:text-rose-800 font-black cursor-pointer"
                            title="Supprimer cette prime exceptionnelle"
                          >
                            ✕
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-semibold mb-0.5 text-[9.5px] text-slate-500">
                    Date de Début * ({formaterDateAffichage(nouveauChallenge.date_debut)})
                  </label>
                  <input
                    type="date"
                    required
                    disabled={enTrainDeSauvegarder}
                    value={nouveauChallenge.date_debut}
                    onFocus={(e) => e.target.select()}
                    onChange={(e) =>
                      setNouveauChallenge({ ...nouveauChallenge, date_debut: e.target.value })
                    }
                    className="w-full bg-slate-50 border rounded-lg p-2 font-bold text-xs text-slate-800"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-0.5 text-[9.5px] text-slate-500">
                    Date de Fin * ({formaterDateAffichage(nouveauChallenge.date_fin)})
                  </label>
                  <input
                    type="date"
                    required
                    disabled={enTrainDeSauvegarder}
                    value={nouveauChallenge.date_fin}
                    onFocus={(e) => e.target.select()}
                    onChange={(e) =>
                      setNouveauChallenge({ ...nouveauChallenge, date_fin: e.target.value })
                    }
                    className="w-full bg-slate-50 border rounded-lg p-2 font-bold text-xs text-slate-800"
                  />
                </div>
              </div>

              <div className="space-y-2.5 pt-2 border-t border-slate-200">
                <div className="flex justify-between items-center">
                  <label className="block font-semibold text-[9.5px] text-slate-500 uppercase">
                    Statuts / Rôles du module {moduleActuel}{' '}
                    <span className="text-orange-600 font-normal lowercase">
                      (cliquez sur un rôle pour afficher les personnes rattachées)
                    </span>{' '}
                    :
                  </label>
                  <button
                    type="button"
                    onClick={() => synchroniserPersonnelEtRolesTempsReel()}
                    className="text-[9.5px] font-bold text-blue-700 hover:text-blue-900 underline cursor-pointer"
                  >
                    🔄 Actualiser personnel
                  </button>
                </div>

                <div className="flex flex-wrap gap-2 bg-slate-50 p-2.5 border rounded-xl">
                  {rolesDisponiblesModule.map((statut) => {
                    const estActifAffichage = statutSelectionnePourAffichage === statut;
                    const nbPersonnesRole = employesModuleCourant.filter((emp) =>
                      roleCorrespondAuStatutClique(obtenirRoleEmploye(emp), statut)
                    ).length;

                    return (
                      <div
                        key={statut}
                        className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg border ${
                          estActifAffichage
                            ? 'bg-orange-50 border-orange-400'
                            : 'bg-white border-slate-200'
                        }`}
                      >
                        <input
                          type="checkbox"
                          disabled={enTrainDeSauvegarder}
                          checked={nouveauChallenge.statuts_concernes.includes(statut)}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            if (checked) {
                              setNouveauChallenge({
                                ...nouveauChallenge,
                                statuts_concernes: [...nouveauChallenge.statuts_concernes, statut],
                              });
                            } else {
                              setNouveauChallenge({
                                ...nouveauChallenge,
                                statuts_concernes: nouveauChallenge.statuts_concernes.filter(
                                  (s) => s !== statut
                                ),
                              });
                            }
                          }}
                          className="cursor-pointer"
                        />
                        <span
                          onClick={() =>
                            setStatutSelectionnePourAffichage(estActifAffichage ? null : statut)
                          }
                          className={`font-bold cursor-pointer transition ${
                            estActifAffichage
                              ? 'text-orange-700 underline'
                              : 'text-slate-700 hover:text-blue-600'
                          }`}
                          title="Cliquer pour afficher la liste des personnes rattachées à ce rôle"
                        >
                          {statut} ({nbPersonnesRole}) 👁️
                        </span>
                      </div>
                    );
                  })}
                </div>

                {statutSelectionnePourAffichage && (
                  <div className="bg-blue-50/90 border border-blue-200 rounded-xl p-3 space-y-2">
                    <div className="flex justify-between items-center text-[10px] font-black text-blue-900 uppercase">
                      <span>
                        👥 Personnes rattachées au rôle « {statutSelectionnePourAffichage} » (
                        {employesDuStatutClique.length})
                      </span>
                      <div className="flex items-center gap-2">
                        {employesDuStatutClique.length > 0 && (
                          <button
                            type="button"
                            disabled={enTrainDeSauvegarder}
                            onClick={() =>
                              basculerSelectionTousEmployesDuRole(employesDuStatutClique)
                            }
                            className="text-blue-700 hover:text-blue-900 underline font-bold text-[9.5px] cursor-pointer"
                          >
                            Tout cocher / décocher
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={enTrainDeSauvegarder}
                          onClick={() => setStatutSelectionnePourAffichage(null)}
                          className="text-slate-500 hover:text-rose-600 font-bold cursor-pointer"
                        >
                          ✕ Fermer
                        </button>
                      </div>
                    </div>
                    {employesDuStatutClique.length === 0 ? (
                      <p className="text-[10px] text-slate-500 italic">
                        Aucune personne rattachée au rôle &quot;{statutSelectionnePourAffichage}
                        &quot; dans la base.
                      </p>
                    ) : (
                      <div className="bg-white border border-blue-200 rounded-lg overflow-hidden">
                        <table className="w-full text-left text-[10.5px]">
                          <thead className="bg-blue-100 text-blue-900 font-extrabold uppercase text-[9.5px]">
                            <tr>
                              <th className="p-2 w-10 text-center">Sel.</th>
                              <th className="p-2 w-10 text-center">N°</th>
                              <th className="p-2">Nom et Prénom</th>
                              <th className="p-2">Rôle / Fonction</th>
                              <th className="p-2">Contact / Téléphone</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-blue-50">
                            {employesDuStatutClique.map((emp, idx) => {
                              const empId = String(emp.id ?? `${obtenirNomEmploye(emp)}_${idx}`);
                              const coche = nouveauChallenge.employes_concernes.includes(empId);
                              return (
                                <tr
                                  key={empId}
                                  onClick={() => {
                                    if (enTrainDeSauvegarder) return;
                                    setNouveauChallenge({
                                      ...nouveauChallenge,
                                      employes_concernes: coche
                                        ? nouveauChallenge.employes_concernes.filter(
                                            (id) => id !== empId
                                          )
                                        : [...nouveauChallenge.employes_concernes, empId],
                                    });
                                  }}
                                  className="hover:bg-blue-50/70 cursor-pointer"
                                >
                                  <td
                                    className="p-2 text-center"
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    <input
                                      type="checkbox"
                                      disabled={enTrainDeSauvegarder}
                                      checked={coche}
                                      onChange={(e) => {
                                        setNouveauChallenge({
                                          ...nouveauChallenge,
                                          employes_concernes: e.target.checked
                                            ? [...nouveauChallenge.employes_concernes, empId]
                                            : nouveauChallenge.employes_concernes.filter(
                                                (id) => id !== empId
                                              ),
                                        });
                                      }}
                                      className="cursor-pointer"
                                    />
                                  </td>
                                  <td className="p-2 text-center font-bold text-slate-500">
                                    {idx + 1}
                                  </td>
                                  <td className="p-2 font-extrabold text-slate-900 uppercase">
                                    {obtenirNomEmploye(emp)} {emp.prenom ? emp.prenom : ''}
                                  </td>
                                  <td className="p-2 font-bold text-blue-800">
                                    {obtenirRoleEmploye(emp) || statutSelectionnePourAffichage}
                                  </td>
                                  <td className="p-2 font-mono text-slate-600">
                                    {emp.telephone || emp.contact || emp.phone || emp.email || 'N/A'}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}

                <div>
                  <label className="block font-semibold mb-1 text-[9.5px] text-slate-500 uppercase">
                    Sélection spécifique des personnes concernées (
                    {nouveauChallenge.employes_concernes.length} sélectionnée(s)) :
                  </label>
                  <div className="max-h-36 overflow-y-auto bg-slate-50 border rounded-xl p-2 space-y-1">
                    {employesAffichablesSelection.length === 0 ? (
                      <p className="text-slate-400 italic">
                        Aucune personne rattachée trouvée dans la base pour ce filtre.
                      </p>
                    ) : (
                      employesAffichablesSelection.map((emp, idx) => {
                        const empId = String(emp.id ?? `${obtenirNomEmploye(emp)}_${idx}`);
                        const isChecked = nouveauChallenge.employes_concernes.includes(empId);
                        return (
                          <label
                            key={empId}
                            className="flex items-center justify-between p-1.5 bg-white rounded-lg hover:bg-slate-100/70 cursor-pointer border border-slate-100"
                          >
                            <span className="font-bold text-slate-800 uppercase">
                              {obtenirNomEmploye(emp)} {emp.prenom ? emp.prenom : ''}{' '}
                              <span className="text-slate-500 font-semibold">
                                ({obtenirRoleEmploye(emp) || 'N/A'})
                              </span>
                            </span>
                            <input
                              type="checkbox"
                              disabled={enTrainDeSauvegarder}
                              checked={isChecked}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setNouveauChallenge({
                                    ...nouveauChallenge,
                                    employes_concernes: [
                                      ...nouveauChallenge.employes_concernes,
                                      empId,
                                    ],
                                  });
                                } else {
                                  setNouveauChallenge({
                                    ...nouveauChallenge,
                                    employes_concernes: nouveauChallenge.employes_concernes.filter(
                                      (id) => id !== empId
                                    ),
                                  });
                                }
                              }}
                              className="cursor-pointer"
                            />
                          </label>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>
            </div>

            <div className="pt-2.5 border-t flex flex-wrap justify-between items-center gap-2">
              <div>
                {challengeEnEdition && permissions.suppression && (
                  <button
                    type="button"
                    disabled={enTrainDeSauvegarder}
                    onClick={supprimerChallenge}
                    className="bg-rose-600 hover:bg-rose-700 disabled:bg-rose-400 text-white font-bold px-3 py-1.5 rounded-lg text-xs cursor-pointer"
                  >
                    {enTrainDeSauvegarder ? 'Patientez...' : 'Supprimer'}
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={enTrainDeSauvegarder}
                  onClick={fermerModaleChallenge}
                  className="bg-slate-200 hover:bg-slate-300 text-slate-800 font-bold px-3 py-1.5 rounded-lg text-xs cursor-pointer"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={enTrainDeSauvegarder}
                  className="bg-emerald-600 hover:bg-emerald-700 disabled:bg-emerald-400 text-white font-bold px-4 py-1.5 rounded-lg text-xs cursor-pointer"
                >
                  {enTrainDeSauvegarder
                    ? 'Enregistrement...'
                    : challengeEnEdition
                      ? 'Mettre à jour'
                      : 'Enregistrer'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      <div
        className={`flex justify-between items-center px-3 py-1 rounded-lg text-[10px] font-bold ${
          isOnline
            ? 'bg-emerald-950 text-emerald-300 border border-emerald-800'
            : 'bg-rose-950 text-rose-300 border border-rose-800'
        }`}
      >
        <div className="flex items-center gap-1.5">
          <span>{isOnline ? '🟢' : '🔴'}</span>
          <span>{isOnline ? 'En ligne · Temps réel actif' : 'Hors ligne'}</span>
        </div>
        {pendingActionsCount > 0 && (
          <button
            type="button"
            onClick={verifierEtSynchroniserFileAttente}
            className="bg-amber-600 hover:bg-amber-500 text-white px-2 py-0.5 rounded font-black uppercase text-[9px] cursor-pointer flex items-center gap-1"
          >
            <span>🔄</span> <span>({pendingActionsCount})</span>
          </button>
        )}
      </div>

      <div className="flex flex-wrap justify-between items-center gap-2 bg-white p-2 rounded-xl border border-slate-200 shadow-2xs">
        <div className="flex items-center gap-2">
          <h3 className="font-extrabold text-slate-800 uppercase text-xs">
            🏆 CHALLENGES COMMERCIAUX [{moduleActuel}] ({challengesAffiches.length} /{' '}
            {challengesFiltres.length})
          </h3>
          {roleNom && (
            <span className="text-[9px] bg-slate-100 text-slate-700 px-2 py-0.5 rounded-full font-bold border border-slate-200">
              Rôle : {roleNom}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {permissions.lecture && (
            <button
              type="button"
              disabled={enTrainDeSauvegarder}
              onClick={() => setModalListeChallengesEnCours(true)}
              className="px-3 py-1.5 rounded-lg font-bold text-[11px] transition shadow-2xs bg-emerald-600 hover:bg-emerald-700 disabled:bg-emerald-400 text-white cursor-pointer"
            >
              📋 État actualisé ({challengesEnCours.length})
            </button>
          )}

          {permissions.creation && (
            <button
              type="button"
              disabled={enTrainDeSauvegarder}
              onClick={ouvrirModaleNouveauChallenge}
              className="px-3 py-1.5 rounded-lg font-bold text-[11px] transition shadow-2xs bg-orange-600 hover:bg-orange-700 disabled:bg-orange-400 text-white cursor-pointer"
            >
              ＋ Nouveau Challenge
            </button>
          )}
        </div>
      </div>

      {!permissions.lecture ? (
        <div className="p-6 text-center bg-rose-50/70 border border-rose-200 rounded-xl space-y-1.5">
          <div className="font-black text-rose-700 uppercase text-xs">
            🔒 Accès refusé aux challenges commerciaux
          </div>
          <p className="text-slate-600 text-[11px] font-medium">
            Votre rôle ({roleNom || 'NON DÉFINI'}) ne dispose pas de l&apos;autorisation de lecture
            pour ce module.
          </p>
        </div>
      ) : (
        <>
          <div className="bg-slate-50 p-1.5 rounded-xl border">
            <input
              type="text"
              disabled={enTrainDeSauvegarder}
              value={recherche}
              onFocus={(e) => e.target.select()}
              onChange={(e) => setRecherche(e.target.value.toUpperCase())}
              placeholder="RECHERCHER UN CHALLENGE..."
              className="w-full bg-white border rounded-lg px-2.5 py-1.5 text-xs outline-none text-slate-900 font-extrabold uppercase placeholder:text-slate-400"
            />
          </div>

          {chargement ? (
            <div className="p-4 text-center text-slate-400">Chargement...</div>
          ) : challengesAffiches.length === 0 ? (
            <div className="p-4 text-center text-slate-400 bg-white border rounded-xl">
              Aucun challenge commercial enregistré.
            </div>
          ) : (
            <div className="space-y-2">
              <div className="overflow-x-auto border rounded-xl bg-white shadow-2xs">
                <table className="w-full text-left text-xs table-fixed">
                  <thead className="bg-slate-50 text-slate-700 border-b uppercase text-[9px] font-extrabold select-none">
                    <tr>
                      <th
                        onClick={() => !enTrainDeSauvegarder && gererTri('nom_challenge')}
                        className="p-2 w-[30%] cursor-pointer hover:bg-slate-100 transition"
                      >
                        <div className="flex items-center gap-1 whitespace-nowrap">
                          <span>Challenge</span> {rendreFlecheTri('nom_challenge')}
                        </div>
                      </th>
                      <th className="p-2 w-[25%]">Période</th>
                      <th className="p-2 w-[18%]">Commission & Primes</th>
                      <th className="p-2 w-[27%] text-right">État & Simulation</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y text-[10.5px]">
                    {challengesAffiches.map((item) => {
                      const tranchesItem = normaliserIntervalles(item.intervalles_journaliers);
                      const primesItem = normaliserPrimesExceptionnelles(item.primes_exceptionnelles);
                      return (
                        <tr
                          key={item.id}
                          onClick={() => {
                            if (enTrainDeSauvegarder) return;
                            if (permissions.modification) {
                              ouvrirEdition(item);
                            } else {
                              ouvrirEtatChallengeActualise(item);
                            }
                          }}
                          className="hover:bg-orange-50/70 cursor-pointer transition select-none"
                        >
                          <td className="p-2 font-extrabold uppercase text-slate-900 truncate">
                            🏆 {item.nom_challenge}
                          </td>
                          <td className="p-2 font-mono text-[9.5px] text-slate-600 font-bold">
                            {formaterDateAffichage(item.date_debut)} au{' '}
                            {formaterDateAffichage(item.date_fin)}
                          </td>
                          <td className="p-2 font-bold text-emerald-600">
                            <div>
                              {item.type_commission === 'INTERVALLES_JOUR'
                                ? `${tranchesItem.length} paliers / j`
                                : `${item.valeur_commission} ${
                                    item.type_commission === 'POURCENTAGE' ? '%' : 'F CFA'
                                  }`}
                            </div>
                            {primesItem.length > 0 && (
                              <div className="text-[9px] text-purple-700 font-extrabold">
                                +{primesItem.length} prime(s) cumul
                              </div>
                            )}
                          </td>
                          <td
                            className="p-2 text-right space-x-1 whitespace-nowrap"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              onClick={() => ouvrirEtatChallengeActualise(item)}
                              className="bg-emerald-600 hover:bg-emerald-700 text-white px-2 py-0.5 rounded font-black text-[9px] shadow-2xs cursor-pointer"
                            >
                              📋 État actualisé
                            </button>
                            <button
                              type="button"
                              onClick={() => ouvrirModaleSimulation(item)}
                              className="bg-sky-100 hover:bg-sky-200 text-sky-800 px-2 py-0.5 rounded font-black text-[9px] border border-sky-200 cursor-pointer"
                            >
                              Évaluer 📊
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {limiteChallenges < challengesFiltres.length && (
                <div className="text-center pt-2 pb-2">
                  <button
                    type="button"
                    disabled={enTrainDeSauvegarder}
                    onClick={() => setLimiteChallenges((prev) => prev + 20)}
                    className="bg-slate-200 hover:bg-slate-300 disabled:opacity-50 text-slate-800 font-extrabold px-4 py-2 rounded-xl text-xs transition shadow-xs border border-slate-300 w-full cursor-pointer"
                  >
                    📥 Charger 20 challenges de plus ({challengesFiltres.length - limiteChallenges}{' '}
                    restants)
                  </button>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}