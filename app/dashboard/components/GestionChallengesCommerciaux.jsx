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

const PRIMES_EXCEPTIONNELLES_DEFAUT = [
  { id: 'prime-exc-1', cumul_min: 336000, cumul_max: 479999, prime: 25000 },
  { id: 'prime-exc-2', cumul_min: 480000, cumul_max: '', prime: 35000 },
];

const TYPES_AJUSTEMENT_OPTIONS = [
  {
    value: 'GRATIFICATION',
    label: 'Gratification / Bonus (+)',
    desc: 'Prime ou bonus ajouté à la rémunération du livreur.',
  },
  {
    value: 'AJUSTEMENT_FRAIS',
    label: 'Ajustement frais / jour (+/-)',
    desc: 'Corrige les frais de livraison pris en compte sur la journée.',
  },
  {
    value: 'AJUSTEMENT_SALAIRE',
    label: 'Ajustement salaire (+/-)',
    desc: 'Ajoute ou déduit un montant directement sur le salaire.',
  },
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

const estErreurTableAbsente = (err) => {
  const code = String(err?.code || '').toUpperCase();
  const msg = String(err?.message || '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    (msg.includes('relation') && msg.includes('does not exist')) ||
    msg.includes('could not find the table')
  );
};

const estErreurRls = (err) => {
  const code = String(err?.code || '').toUpperCase();
  const msg = String(err?.message || '').toLowerCase();
  return code === '42501' || msg.includes('row-level security') || msg.includes('violates row-level');
};

const formaterErreurSupabase = (err) => {
  if (!err) return 'Erreur inconnue.';
  const parts = [
    err.code ? `[${err.code}]` : '',
    err.message || '',
    err.details ? `(${err.details})` : '',
    err.hint ? `Indice : ${err.hint}` : '',
  ].filter(Boolean);
  return parts.join(' ') || 'Erreur Supabase inconnue.';
};

const normaliserSnapshotAjustement = (form) => ({
  challenge_id: String(form?.challenge_id || ''),
  date_ajustement: normaliserDateIso(form?.date_ajustement || ''),
  livreur_nom: normaliserTexteRole(form?.livreur_nom || ''),
  type_ajustement: String(form?.type_ajustement || 'GRATIFICATION'),
  montant: String(form?.montant ?? '').trim(),
  motif: String(form?.motif || '').trim(),
});

const normaliserSnapshotChallenge = (form) =>
  JSON.stringify({
    nom_challenge: String(form?.nom_challenge || '').trim().toUpperCase(),
    type_commission: String(form?.type_commission || 'INTERVALLES_JOUR'),
    valeur_commission: String(form?.valeur_commission ?? 0),
    applique_sur: String(form?.applique_sur || 'FRAIS_DE_LIVRAISON'),
    date_debut: normaliserDateIso(form?.date_debut || ''),
    date_fin: normaliserDateIso(form?.date_fin || ''),
    employes_concernes: [...(form?.employes_concernes || [])].map(String).sort(),
    statuts_concernes: [...(form?.statuts_concernes || [])].map(normaliserTexteRole).sort(),
    intervalles_journaliers: (form?.intervalles_journaliers || []).map((t) => ({
      min: Number(t.min ?? 0),
      max: t.max === '' ? '' : Number(t.max ?? 0),
      salaire_journalier: Number(t.salaire_journalier ?? 0),
    })),
    primes_exceptionnelles: (form?.primes_exceptionnelles || []).map((p) => ({
      cumul_min: Number(p.cumul_min ?? 0),
      cumul_max: p.cumul_max === '' ? '' : Number(p.cumul_max ?? 0),
      prime: Number(p.prime ?? 0),
    })),
  });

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
  const cleCacheAjustements = `ajustements_challenges_livreurs_${entrepriseIdActif}_${moduleActuel}`;
  const cleBackupAjustements = `4ts_ajustements_backup_${entrepriseIdActif}_${moduleActuel}`;
  const cleQueueAjustements = `4ts_ajustements_queue_${entrepriseIdActif}_${moduleActuel}`;

  const lireAjustementsLocaux = useCallback(() => {
    const cache = localSync.recupererDonneesLocales(cleCacheAjustements);
    const listeCache = Array.isArray(cache) ? cache : [];
    if (typeof window === 'undefined') return listeCache;
    try {
      const rawBackup = localStorage.getItem(cleBackupAjustements);
      const parsedBackup = rawBackup ? JSON.parse(rawBackup) : [];
      const listeBackup = Array.isArray(parsedBackup) ? parsedBackup : [];
      const map = new Map();
      [...listeCache, ...listeBackup].forEach((item) => {
        if (item && item.id !== undefined) {
          map.set(String(item.id), item);
        }
      });
      return Array.from(map.values());
    } catch (e) {
      return listeCache;
    }
  }, [cleCacheAjustements, cleBackupAjustements]);

  const persisterAjustementsLocaux = useCallback(
    (liste) => {
      const propre = Array.isArray(liste) ? liste : [];
      localSync.sauvegarderDonneesLocales(cleCacheAjustements, propre);
      if (typeof window !== 'undefined') {
        try {
          localStorage.setItem(cleBackupAjustements, JSON.stringify(propre.slice(0, 2000)));
        } catch (e) {}
      }
    },
    [cleCacheAjustements, cleBackupAjustements]
  );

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
  const [ajustementsLivreurs, setAjustementsLivreurs] = useState(() => lireAjustementsLocaux());
  const [tableAjustementsDispo, setTableAjustementsDispo] = useState(true);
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
  const [modalAjustementOuverte, setModalAjustementOuverte] = useState(false);
  const [modalFiltreLivreurEtatOuverte, setModalFiltreLivreurEtatOuverte] = useState(false);
  const [rechercheFiltreLivreurEtat, setRechercheFiltreLivreurEtat] = useState('');

  const [sousModaleAjustement, setSousModaleAjustement] = useState(null);
  const [rechercheLivreurModale, setRechercheLivreurModale] = useState('');
  const [ajustementEnEditionId, setAjustementEnEditionId] = useState(null);

  const [snapshotAjustementInitial, setSnapshotAjustementInitial] = useState(null);
  const [snapshotChallengeInitial, setSnapshotChallengeInitial] = useState('');
  const [snapshotSimulationInitial, setSnapshotSimulationInitial] = useState('');

  const [challengeEtatActuel, setChallengeEtatActuel] = useState(null);
  const [filtreLivreurEtat, setFiltreLivreurEtat] = useState('TOUS');

  const [challengeEnEdition, setChallengeEnEdition] = useState(null);
  const [recherche, setRecherche] = useState('');

  const [modalNotification, setModalNotification] = useState(null);
  const [modalConfirmation, setModalConfirmation] = useState(null);

  const [formAjustement, setFormAjustement] = useState({
    challenge_id: '',
    date_ajustement: dateDuJourStr,
    livreur_nom: '',
    type_ajustement: 'GRATIFICATION',
    montant: '',
    motif: '',
  });
  const [filtreAjustementLivreur, setFiltreAjustementLivreur] = useState('TOUS');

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

  const obtenirNomEmploye = useCallback(
    (emp) =>
      emp.nom_complet ||
      emp.nom ||
      emp.nom_employe ||
      [emp.prenom, emp.nom].filter(Boolean).join(' ') ||
      'Nom non renseigné',
    []
  );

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

  const synchroniserAjustementsLivreurs = useCallback(
    async (silencieux = true) => {
      const listeLocale = lireAjustementsLocaux();
      const ajustementsLocauxUniquement = listeLocale.filter(
        (a) => a && (a._local_only || String(a.id || '').startsWith('local_aj_'))
      );

      if (!silencieux && listeLocale.length > 0) {
        setAjustementsLivreurs(listeLocale);
      }

      if (!entrepriseIdActif || (typeof navigator !== 'undefined' && !navigator.onLine)) {
        setAjustementsLivreurs(listeLocale);
        return;
      }

      try {
        const { data, error } = await supabase
          .from('ajustements_challenges_livreurs')
          .select('*')
          .eq('id_entreprise', entrepriseIdActif)
          .eq('module', moduleActuel)
          .order('date_ajustement', { ascending: false })
          .order('created_at', { ascending: false })
          .limit(2000);

        if (error) {
          if (estErreurTableAbsente(error)) {
            setTableAjustementsDispo(false);
            setAjustementsLivreurs(listeLocale);
            return;
          }
          throw error;
        }

        setTableAjustementsDispo(true);
        const rows = Array.isArray(data) ? data : [];

        const mapFusion = new Map();
        rows.forEach((r) => {
          if (r && r.id !== undefined) mapFusion.set(String(r.id), r);
        });
        ajustementsLocauxUniquement.forEach((locItem) => {
          const doublonDistant = rows.some(
            (r) =>
              normaliserDateIso(r.date_ajustement) === normaliserDateIso(locItem.date_ajustement) &&
              normaliserTexteRole(r.livreur_nom) === normaliserTexteRole(locItem.livreur_nom) &&
              String(r.type_ajustement || '') === String(locItem.type_ajustement || '') &&
              Number(r.montant || 0) === Number(locItem.montant || 0) &&
              String(r.motif || '').trim() === String(locItem.motif || '').trim()
          );
          if (!doublonDistant) {
            mapFusion.set(String(locItem.id), locItem);
          }
        });

        const fusionnee = Array.from(mapFusion.values()).sort((a, b) => {
          const da = normaliserDateIso(a.date_ajustement);
          const db = normaliserDateIso(b.date_ajustement);
          if (da !== db) return db.localeCompare(da);
          return String(b.created_at || '').localeCompare(String(a.created_at || ''));
        });

        setAjustementsLivreurs(fusionnee);
        persisterAjustementsLocaux(fusionnee);
      } catch (err) {
        console.warn('Synchronisation ajustements livreurs :', formaterErreurSupabase(err));
        setAjustementsLivreurs(listeLocale);
      }
    },
    [entrepriseIdActif, moduleActuel, lireAjustementsLocaux, persisterAjustementsLocaux]
  );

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
            synchroniserAjustementsLivreurs(true),
          ]);
        } else {
          setRolesList(rolesDefautModuleActuel);
          await Promise.all([
            synchroniserCommandesLivraisonTempsReel(true),
            synchroniserAjustementsLivreurs(true),
          ]);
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
      synchroniserAjustementsLivreurs,
      rolesDefautModuleActuel,
    ]
  );

  const mettreAJourCompteurFileAttente = useCallback(() => {
    try {
      const queueChallenges = JSON.parse(
        localStorage.getItem(`4ts_challenges_queue_${entrepriseIdActif}_${moduleActuel}`) || '[]'
      );
      const queueAjustements = JSON.parse(localStorage.getItem(cleQueueAjustements) || '[]');
      setPendingActionsCount(queueChallenges.length + queueAjustements.length);
    } catch (e) {
      setPendingActionsCount(0);
    }
  }, [entrepriseIdActif, moduleActuel, cleQueueAjustements]);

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

  const ajouterAjustementHorsLigne = useCallback(
    (typeAction, payload) => {
      try {
        const queue = JSON.parse(localStorage.getItem(cleQueueAjustements) || '[]');
        queue.push({ id: Date.now(), type: typeAction, payload, timestamp: new Date().toISOString() });
        localStorage.setItem(cleQueueAjustements, JSON.stringify(queue));
        mettreAJourCompteurFileAttente();
      } catch (err) {
        console.error('Erreur mise en cache hors ligne ajustements :', err);
      }
    },
    [cleQueueAjustements, mettreAJourCompteurFileAttente]
  );

  const verifierEtSynchroniserFileAttente = useCallback(async () => {
    if (!navigator.onLine) return;
    try {
      const cleQueueChallenges = `4ts_challenges_queue_${entrepriseIdActif}_${moduleActuel}`;
      const queue = JSON.parse(localStorage.getItem(cleQueueChallenges) || '[]');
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

      localStorage.setItem(cleQueueChallenges, JSON.stringify(resteQueue));

      const queueAj = JSON.parse(localStorage.getItem(cleQueueAjustements) || '[]');
      const resteAj = [];
      for (const action of queueAj) {
        try {
          if (action.type === 'INSERT_AJUSTEMENT') {
            const { id, _local_only, updated_at, ...cleanPayload } = action.payload || {};
            const { error } = await supabase
              .from('ajustements_challenges_livreurs')
              .insert([cleanPayload]);
            if (error) throw error;
          } else if (action.type === 'UPDATE_AJUSTEMENT') {
            const { updated_at, ...cleanData } = action.payload.data || {};
            const { error } = await supabase
              .from('ajustements_challenges_livreurs')
              .update(cleanData)
              .eq('id', action.payload.id);
            if (error) throw error;
          } else if (action.type === 'DELETE_AJUSTEMENT') {
            const { error } = await supabase
              .from('ajustements_challenges_livreurs')
              .delete()
              .eq('id', action.payload.id);
            if (error) throw error;
          }
        } catch (err) {
          if (!estErreurTableAbsente(err)) resteAj.push(action);
        }
      }
      localStorage.setItem(cleQueueAjustements, JSON.stringify(resteAj));

      mettreAJourCompteurFileAttente();
      if (resteQueue.length === 0 && resteAj.length === 0) {
        chargerChallenges(true);
      }
    } catch (err) {
      console.error('Erreur globale synchronisation challenges :', err);
    }
  }, [
    entrepriseIdActif,
    moduleActuel,
    cleQueueAjustements,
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
        synchroniserAjustementsLivreurs(true);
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

      nouveauCanal.on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'ajustements_challenges_livreurs',
          filter: `id_entreprise=eq.${entrepriseIdActif}`,
        },
        () => {
          if (estMonte) synchroniserAjustementsLivreurs(true);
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
    synchroniserAjustementsLivreurs,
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

  const livreursSuggestions = useMemo(() => {
    const noms = new Set();
    employesList.forEach((emp) => {
      const n = normaliserTexteRole(obtenirNomEmploye(emp));
      if (n) noms.add(n);
    });
    commandesLivraison.forEach((c) => {
      const n = normaliserTexteRole(c.vendeur_livreur);
      if (n) noms.add(n);
    });
    ajustementsLivreurs.forEach((a) => {
      const n = normaliserTexteRole(a.livreur_nom);
      if (n) noms.add(n);
    });
    return Array.from(noms).sort((a, b) => a.localeCompare(b, 'fr'));
  }, [employesList, commandesLivraison, ajustementsLivreurs, obtenirNomEmploye]);

  const resoudreLivreursCiblesChallenge = useCallback(
    (challengeObj) => {
      if (!challengeObj) return { noms: new Set(), filtrageActif: false };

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

  const etatChallengeCalcule = useMemo(() => {
    if (!challengeEtatActuel || !permissions.lecture) {
      return {
        lignesJournalieres: [],
        lignesFiltrees: [],
        feuillesParLivreur: [],
        resumeParLivreur: [],
        resumeFiltre: [],
        ajustementsFiltres: [],
        livreursDisponibles: [],
        totalFraisPeriode: 0,
        totalSalairePeriode: 0,
        totalPrimesExceptionnelles: 0,
        totalGratificationsPeriode: 0,
        totalAjustementsSalairePeriode: 0,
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
          montantFraisCommandes: 0,
          ajustementFrais: 0,
          gratification: 0,
          ajustementSalaire: 0,
          nbCommandes: 0,
          nbAjustements: 0,
        });
      }

      const entry = mapJourLivreur.get(cle);
      entry.montantFraisCommandes += fraisCmd;
      entry.nbCommandes += 1;
    });

    const ajustementsPertinents = ajustementsLivreurs.filter((aj) => {
      if (aj.challenge_id && String(aj.challenge_id) !== String(challengeEtatActuel.id)) {
        return false;
      }
      const dateAj = normaliserDateIso(aj.date_ajustement);
      if (!dateAj) return false;
      if (dateDebut && dateAj < dateDebut) return false;
      if (dateFin && dateAj > dateFin) return false;

      const livreurNom = normaliserTexteRole(aj.livreur_nom);
      if (!livreurNom) return false;
      if (filtrageActif && !nomsCibles.has(livreurNom)) return false;
      return true;
    });

    ajustementsPertinents.forEach((aj) => {
      const dateAj = normaliserDateIso(aj.date_ajustement);
      const livreurNom = normaliserTexteRole(aj.livreur_nom);
      const cle = `${dateAj}__${livreurNom}`;
      const montant = Number(aj.montant) || 0;

      if (!mapJourLivreur.has(cle)) {
        mapJourLivreur.set(cle, {
          cle,
          date: dateAj,
          livreur: livreurNom,
          montantFraisCommandes: 0,
          ajustementFrais: 0,
          gratification: 0,
          ajustementSalaire: 0,
          nbCommandes: 0,
          nbAjustements: 0,
        });
      }

      const entry = mapJourLivreur.get(cle);
      entry.nbAjustements += 1;
      if (aj.type_ajustement === 'AJUSTEMENT_FRAIS') {
        entry.ajustementFrais += montant;
      } else if (aj.type_ajustement === 'AJUSTEMENT_SALAIRE') {
        entry.ajustementSalaire += montant;
      } else {
        entry.gratification += montant;
      }
    });

    const entreesTriees = Array.from(mapJourLivreur.values())
      .map((item) => ({
        ...item,
        montantFrais: Math.max(0, item.montantFraisCommandes + item.ajustementFrais),
      }))
      .sort((a, b) => {
        if (a.date !== b.date) return a.date.localeCompare(b.date);
        return a.livreur.localeCompare(b.livreur);
      });

    const fraisParLivreurGlobal = new Map();
    const gratifParLivreurGlobal = new Map();
    const ajustSalaireParLivreurGlobal = new Map();

    entreesTriees.forEach((item) => {
      fraisParLivreurGlobal.set(
        item.livreur,
        (fraisParLivreurGlobal.get(item.livreur) || 0) + item.montantFrais
      );
      gratifParLivreurGlobal.set(
        item.livreur,
        (gratifParLivreurGlobal.get(item.livreur) || 0) + item.gratification
      );
      ajustSalaireParLivreurGlobal.set(
        item.livreur,
        (ajustSalaireParLivreurGlobal.get(item.livreur) || 0) + item.ajustementSalaire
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
      const salaireStandardJour = Number(evalJour.salaire) || 0;
      const salaireJourEffectif = salaireStandardJour + item.gratification + item.ajustementSalaire;

      const cumulFraisLivreur = (cumulFraisParLivreur.get(item.livreur) || 0) + item.montantFrais;
      cumulFraisParLivreur.set(item.livreur, cumulFraisLivreur);

      const cumulSalaireLivreur =
        (cumulSalaireParLivreur.get(item.livreur) || 0) + salaireJourEffectif;
      cumulSalaireParLivreur.set(item.livreur, cumulSalaireLivreur);

      const totalFraisLivreurPeriode = fraisParLivreurGlobal.get(item.livreur) || 0;
      const evalPrimeLivreur = calculerPrimeExceptionnelleGlobale(
        totalFraisLivreurPeriode,
        primesExc
      );
      const totalGratifLivreur = gratifParLivreurGlobal.get(item.livreur) || 0;
      const totalAjustSalLivreur = ajustSalaireParLivreurGlobal.get(item.livreur) || 0;

      if (!resumeMap.has(item.livreur)) {
        resumeMap.set(item.livreur, {
          livreur: item.livreur,
          joursActifs: 0,
          nbCommandes: 0,
          totalFrais: 0,
          cumulSalaireStandard: 0,
          totalGratifications: 0,
          totalAjustementsSalaire: 0,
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
      resLiv.cumulSalaireStandard += salaireStandardJour;
      resLiv.totalGratifications = totalGratifLivreur;
      resLiv.totalAjustementsSalaire = totalAjustSalLivreur;
      resLiv.cumulSalaire = cumulSalaireLivreur;
      resLiv.primeExceptionnelle = evalPrimeLivreur.prime;
      resLiv.libellePrime = evalPrimeLivreur.libellePrime;
      resLiv.totalGeneral = cumulSalaireLivreur + evalPrimeLivreur.prime;

      return {
        id: `${item.cle}_${idx}`,
        date: item.date,
        livreur: item.livreur,
        montantFrais: item.montantFrais,
        ajustementFrais: item.ajustementFrais,
        gratification: item.gratification,
        ajustementSalaire: item.ajustementSalaire,
        cumulFraisLivreur,
        montantSalaireStandard: salaireStandardJour,
        montantSalaire: salaireJourEffectif,
        cumulSalaireLivreur,
        primeExceptionnelleLivreur: evalPrimeLivreur.prime,
        libellePrimeLivreur: evalPrimeLivreur.libellePrime,
        nbCommandes: item.nbCommandes,
        nbAjustements: item.nbAjustements,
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

    const ajustementsFiltres =
      filtreLivreurEtat && filtreLivreurEtat !== 'TOUS'
        ? ajustementsPertinents.filter(
            (a) => normaliserTexteRole(a.livreur_nom) === filtreLivreurEtat
          )
        : ajustementsPertinents;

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
    const totalGratificationsPeriode = resumeFiltre.reduce(
      (acc, r) => acc + (Number(r.totalGratifications) || 0),
      0
    );
    const totalAjustementsSalairePeriode = resumeFiltre.reduce(
      (acc, r) => acc + (Number(r.totalAjustementsSalaire) || 0),
      0
    );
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
      ajustementsFiltres,
      livreursDisponibles,
      totalFraisPeriode,
      totalSalairePeriode,
      totalGratificationsPeriode,
      totalAjustementsSalairePeriode,
      totalPrimesExceptionnelles,
      totalGeneralPeriode,
      totalCommandesPeriode,
    };
  }, [
    challengeEtatActuel,
    permissions.lecture,
    commandesLivraison,
    ajustementsLivreurs,
    dateDuJourStr,
    normaliserIntervalles,
    normaliserPrimesExceptionnelles,
    resoudreLivreursCiblesChallenge,
    calculerSalaireJournalierParGrille,
    calculerPrimeExceptionnelleGlobale,
    filtreLivreurEtat,
  ]);

  const reinitialiserFormAjustement = useCallback(
    (challengeRef = null, livreurPreselectionne = '') => {
      const cibleChallenge =
        challengeRef || challengeEtatActuel || challengesEnCours[0] || challenges[0] || null;
      const initial = {
        challenge_id: cibleChallenge?.id ? String(cibleChallenge.id) : '',
        date_ajustement: dateDuJourStr,
        livreur_nom: livreurPreselectionne
          ? normaliserTexteRole(livreurPreselectionne)
          : livreursSuggestions[0] || '',
        type_ajustement: 'GRATIFICATION',
        montant: '',
        motif: '',
      };
      setAjustementEnEditionId(null);
      setFormAjustement(initial);
      setSnapshotAjustementInitial(normaliserSnapshotAjustement(initial));
    },
    [challengeEtatActuel, challengesEnCours, challenges, dateDuJourStr, livreursSuggestions]
  );

  const ouvrirModaleAjustement = useCallback(
    (challengeRef = null, livreurPreselectionne = '') => {
      if (!permissions.creation && !permissions.modification) {
        afficherNotif(
          'Votre profil n’a pas le droit d’ajouter une gratification ou un ajustement.',
          'erreur',
          'Accès refusé'
        );
        return;
      }
      reinitialiserFormAjustement(challengeRef, livreurPreselectionne);
      setFiltreAjustementLivreur(
        livreurPreselectionne ? normaliserTexteRole(livreurPreselectionne) : 'TOUS'
      );
      setSousModaleAjustement(null);
      setRechercheLivreurModale('');
      setModalAjustementOuverte(true);
      synchroniserAjustementsLivreurs(true);
    },
    [
      permissions.creation,
      permissions.modification,
      reinitialiserFormAjustement,
      synchroniserAjustementsLivreurs,
    ]
  );

  const chargerAjustementPourEdition = useCallback(
    (ajItem) => {
      if (!permissions.modification) {
        afficherNotif('Vous n’avez pas le droit de modifier cet ajustement.', 'erreur', 'Accès refusé');
        return;
      }
      const nextForm = {
        challenge_id: ajItem.challenge_id ? String(ajItem.challenge_id) : '',
        date_ajustement: normaliserDateIso(ajItem.date_ajustement) || dateDuJourStr,
        livreur_nom: normaliserTexteRole(ajItem.livreur_nom),
        type_ajustement: ajItem.type_ajustement || 'GRATIFICATION',
        montant: String(ajItem.montant ?? ''),
        motif: ajItem.motif || '',
      };
      setAjustementEnEditionId(ajItem.id);
      setFormAjustement(nextForm);
      setSnapshotAjustementInitial(normaliserSnapshotAjustement(nextForm));
    },
    [permissions.modification, dateDuJourStr]
  );

  const aChangeAjustement = useMemo(() => {
    const courant = normaliserSnapshotAjustement(formAjustement);
    const montantNum = Number(courant.montant);
    const valide =
      Boolean(courant.livreur_nom) &&
      Number.isFinite(montantNum) &&
      montantNum !== 0 &&
      !(courant.type_ajustement === 'GRATIFICATION' && montantNum < 0);

    if (!valide) return false;
    if (!snapshotAjustementInitial) return true;
    return JSON.stringify(courant) !== JSON.stringify(snapshotAjustementInitial);
  }, [formAjustement, snapshotAjustementInitial]);

  const enregistrerAjustementLivreur = async (e) => {
    e.preventDefault();
    if (enTrainDeSauvegarder || !aChangeAjustement) return;

    const estEdition = Boolean(ajustementEnEditionId);
    if (estEdition && !permissions.modification) {
      afficherNotif('Modification non autorisée.', 'erreur', 'Accès refusé');
      return;
    }
    if (!estEdition && !permissions.creation) {
      afficherNotif('Création non autorisée.', 'erreur', 'Accès refusé');
      return;
    }

    const livreurNom = normaliserTexteRole(formAjustement.livreur_nom);
    const montantNum = Number(formAjustement.montant);
    const dateAj = normaliserDateIso(formAjustement.date_ajustement) || dateDuJourStr;

    if (!livreurNom) {
      afficherNotif('Veuillez sélectionner le livreur.', 'erreur', 'Champ requis');
      return;
    }
    if (!Number.isFinite(montantNum) || montantNum === 0) {
      afficherNotif('Veuillez saisir un montant différent de 0.', 'erreur', 'Montant invalide');
      return;
    }
    if (formAjustement.type_ajustement === 'GRATIFICATION' && montantNum < 0) {
      afficherNotif(
        'Une gratification doit être positive. Pour réduire, choisissez « Ajustement salaire (+/-) ».',
        'erreur',
        'Montant invalide'
      );
      return;
    }

    setEnTrainDeSauvegarder(true);
    try {
      const payloadBase = {
        id_entreprise: entrepriseIdActif,
        module: moduleActuel,
        challenge_id: formAjustement.challenge_id || null,
        date_ajustement: dateAj,
        livreur_nom: livreurNom,
        type_ajustement: formAjustement.type_ajustement,
        montant: montantNum,
        motif: String(formAjustement.motif || '').trim() || 'Ajustement manuel challenge',
        created_by: sessionLocale.email || sessionLocale.nom || 'UTILISATEUR',
      };

      const executerEcritureAjustement = async (ecrireFn) => {
        const res = await ecrireFn(payloadBase);
        if (
          res.error &&
          String(res.error.code || '').toUpperCase() === 'PGRST204' &&
          String(res.error.message || '').includes('updated_at')
        ) {
          return await ecrireFn({ ...payloadBase, updated_at: new Date().toISOString() });
        }
        return res;
      };

      const estLigneLocale =
        estEdition &&
        (String(ajustementEnEditionId).startsWith('local_aj_') ||
          ajustementsLivreurs.find((a) => a.id === ajustementEnEditionId)?._local_only);

      const finaliserResetForm = () => {
        const nextForm = { ...formAjustement, montant: '', motif: '' };
        setAjustementEnEditionId(null);
        setFormAjustement(nextForm);
        setSnapshotAjustementInitial(normaliserSnapshotAjustement(nextForm));
      };

      const sauvegarderLocalement = (messageNotif, typeNotif = 'info', titreNotif = 'Cache local') => {
        const payloadLocal = { ...payloadBase, updated_at: new Date().toISOString() };
        let nextListe;
        if (estEdition) {
          nextListe = ajustementsLivreurs.map((a) =>
            a.id === ajustementEnEditionId ? { ...a, ...payloadLocal, _local_only: true } : a
          );
          if (!navigator.onLine && !estLigneLocale) {
            ajouterAjustementHorsLigne('UPDATE_AJUSTEMENT', {
              id: ajustementEnEditionId,
              data: payloadBase,
            });
          }
        } else {
          const localItem = {
            ...payloadLocal,
            id: `local_aj_${Date.now()}`,
            created_at: new Date().toISOString(),
            _local_only: true,
          };
          nextListe = [localItem, ...ajustementsLivreurs];
          if (!navigator.onLine) {
            ajouterAjustementHorsLigne('INSERT_AJUSTEMENT', payloadBase);
          }
        }
        setAjustementsLivreurs(nextListe);
        persisterAjustementsLocaux(nextListe);
        finaliserResetForm();
        afficherNotif(messageNotif, typeNotif, titreNotif);
      };

      if (!navigator.onLine) {
        sauvegarderLocalement(
          'Ajustement enregistré hors ligne (sera synchronisé au retour réseau).',
          'info',
          'Hors ligne'
        );
        return;
      }

      if (estEdition && !estLigneLocale) {
        const { data, error } = await executerEcritureAjustement((p) =>
          supabase
            .from('ajustements_challenges_livreurs')
            .update(p)
            .eq('id', ajustementEnEditionId)
            .select()
        );

        if (error) {
          if (estErreurTableAbsente(error)) {
            setTableAjustementsDispo(false);
            sauvegarderLocalement(
              'Table SQL absente : ajustement conservé en cache local. Exécutez le script SQL fourni.',
              'info',
              'Cache local'
            );
            return;
          }
          throw error;
        }

        setTableAjustementsDispo(true);
        const updated = (Array.isArray(data) && data[0]) || {
          ...payloadBase,
          id: ajustementEnEditionId,
        };
        const nextListe = ajustementsLivreurs.map((a) =>
          a.id === ajustementEnEditionId ? updated : a
        );
        setAjustementsLivreurs(nextListe);
        persisterAjustementsLocaux(nextListe);
        finaliserResetForm();
        afficherNotif('Ajustement mis à jour avec succès.', 'succes', 'Mis à jour');
      } else {
        const { data, error } = await executerEcritureAjustement((p) =>
          supabase.from('ajustements_challenges_livreurs').insert([p]).select()
        );

        if (error) {
          if (estErreurTableAbsente(error)) {
            setTableAjustementsDispo(false);
            sauvegarderLocalement(
              'Table SQL absente : ajustement conservé en cache local. Exécutez le script SQL fourni.',
              'info',
              'Cache local'
            );
            return;
          }
          throw error;
        }

        setTableAjustementsDispo(true);
        const inserted = (Array.isArray(data) && data[0]) || {
          ...payloadBase,
          id: `aj_${Date.now()}`,
          created_at: new Date().toISOString(),
        };
        const nextListe = estLigneLocale
          ? ajustementsLivreurs.map((a) => (a.id === ajustementEnEditionId ? inserted : a))
          : [inserted, ...ajustementsLivreurs];
        setAjustementsLivreurs(nextListe);
        persisterAjustementsLocaux(nextListe);
        finaliserResetForm();
        afficherNotif('Gratification / ajustement enregistré dans Supabase.', 'succes', 'Enregistré');
      }
    } catch (err) {
      const msg = estErreurRls(err)
        ? `Politique RLS Supabase bloquée sur "ajustements_challenges_livreurs". ${formaterErreurSupabase(err)}`
        : formaterErreurSupabase(err);
      afficherNotif(msg, 'erreur', 'Erreur Supabase');
    } finally {
      setEnTrainDeSauvegarder(false);
    }
  };

  const supprimerAjustementLivreur = async (ajItem) => {
    if (!permissions.suppression || enTrainDeSauvegarder) return;
    setEnTrainDeSauvegarder(true);
    try {
      const estLocal =
        String(ajItem.id).startsWith('local_aj_') || Boolean(ajItem._local_only);
      if (navigator.onLine && tableAjustementsDispo && !estLocal) {
        const { error } = await supabase
          .from('ajustements_challenges_livreurs')
          .delete()
          .eq('id', ajItem.id);
        if (error && !estErreurTableAbsente(error)) throw error;
      } else if (!navigator.onLine && !estLocal) {
        ajouterAjustementHorsLigne('DELETE_AJUSTEMENT', { id: ajItem.id });
      }
      const nextListe = ajustementsLivreurs.filter((a) => a.id !== ajItem.id);
      setAjustementsLivreurs(nextListe);
      persisterAjustementsLocaux(nextListe);
      if (ajustementEnEditionId === ajItem.id) {
        const nextForm = { ...formAjustement, montant: '', motif: '' };
        setAjustementEnEditionId(null);
        setFormAjustement(nextForm);
        setSnapshotAjustementInitial(normaliserSnapshotAjustement(nextForm));
      }
      afficherNotif('Ajustement supprimé.', 'succes', 'Supprimé');
    } catch (err) {
      const msg = estErreurRls(err)
        ? `Suppression bloquée par RLS Supabase. ${formaterErreurSupabase(err)}`
        : formaterErreurSupabase(err);
      afficherNotif(msg, 'erreur', 'Erreur Supabase');
    } finally {
      setEnTrainDeSauvegarder(false);
    }
  };

  const demanderSuppressionAjustement = (ajItem) => {
    if (!permissions.suppression || enTrainDeSauvegarder) return;
    setModalConfirmation({
      titre: 'Supprimer l’ajustement',
      message: `Supprimer l’ajustement de ${Number(ajItem.montant || 0).toLocaleString('fr-FR')} F pour ${ajItem.livreur_nom} (${formaterDateAffichage(ajItem.date_ajustement)}) ?`,
      onConfirm: () => {
        setModalConfirmation(null);
        supprimerAjustementLivreur(ajItem);
      },
    });
  };

  const ajustementsModaleFiltres = useMemo(() => {
    return ajustementsLivreurs.filter((aj) => {
      if (
        filtreAjustementLivreur !== 'TOUS' &&
        normaliserTexteRole(aj.livreur_nom) !== filtreAjustementLivreur
      ) {
        return false;
      }
      return true;
    });
  }, [ajustementsLivreurs, filtreAjustementLivreur]);

  const livreursFiltresModale = useMemo(() => {
    const q = rechercheLivreurModale.trim().toUpperCase();
    if (!q) return livreursSuggestions;
    return livreursSuggestions.filter((n) => n.toUpperCase().includes(q));
  }, [livreursSuggestions, rechercheLivreurModale]);

  const livreursEtatFiltresModale = useMemo(() => {
    const q = rechercheFiltreLivreurEtat.trim().toUpperCase();
    const liste = etatChallengeCalcule.livreursDisponibles || [];
    if (!q) return liste;
    return liste.filter((n) => n.toUpperCase().includes(q));
  }, [etatChallengeCalcule.livreursDisponibles, rechercheFiltreLivreurEtat]);

  const labelTypeAjustementActuel = useMemo(() => {
    const found = TYPES_AJUSTEMENT_OPTIONS.find(
      (t) => t.value === formAjustement.type_ajustement
    );
    return found ? found.label : 'Gratification / Bonus (+)';
  }, [formAjustement.type_ajustement]);

  const labelChallengeLieActuel = useMemo(() => {
    if (!formAjustement.challenge_id) return 'Tous les challenges du module';
    const found = challenges.find((c) => String(c.id) === String(formAjustement.challenge_id));
    return found ? found.nom_challenge : 'Tous les challenges du module';
  }, [formAjustement.challenge_id, challenges]);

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
      return String(a.livreur || '').localeCompare(String(b.livreur || ''), 'fr');
    });

    const lignesResumeHtml = resumeClassesParPerformance
      .map((res, index) => {
        const ajustTotalLiv =
          (Number(res.totalGratifications) || 0) + (Number(res.totalAjustementsSalaire) || 0);
        return `
        <tr>
          <td class="num-col">${index + 1}</td>
          <td class="bold uppercase">${echapperHtml(res.livreur)}</td>
          <td class="center">${Number(res.joursActifs || 0)} j</td>
          <td class="center">${Number(res.nbCommandes || 0)}</td>
          <td class="right mono">${Number(res.totalFrais || 0).toLocaleString('fr-FR')} F</td>
          <td class="right mono text-emerald">${Number(res.cumulSalaireStandard || 0).toLocaleString('fr-FR')} F</td>
          <td class="right mono">${ajustTotalLiv >= 0 ? '+' : ''}${ajustTotalLiv.toLocaleString('fr-FR')} F</td>
          <td class="right mono text-purple">+${Number(res.primeExceptionnelle || 0).toLocaleString('fr-FR')} F<div class="sub-note">${echapperHtml(res.libellePrime)}</div></td>
          <td class="right mono total-cell">${Number(res.totalGeneral || 0).toLocaleString('fr-FR')} F</td>
        </tr>`;
      })
      .join('');

    const feuillesParLivreurHtml = etatChallengeCalcule.feuillesParLivreur
      .map((feuille, idxFeuille) => {
        const lignesFeuilleHtml = feuille.lignes
          .map(
            (ligne) => `
            <tr>
              <td class="mono">${echapperHtml(formaterDateAffichage(ligne.date))}</td>
              <td class="center">${Number(ligne.nbCommandes || 0)}</td>
              <td>${echapperHtml(ligne.palier)}${
                ligne.gratification || ligne.ajustementSalaire || ligne.ajustementFrais
                  ? `<div class="sub-note">Ajust. : frais ${ligne.ajustementFrais >= 0 ? '+' : ''}${Number(ligne.ajustementFrais || 0).toLocaleString('fr-FR')} F, gratif/sal ${ligne.gratification + ligne.ajustementSalaire >= 0 ? '+' : ''}${Number((ligne.gratification || 0) + (ligne.ajustementSalaire || 0)).toLocaleString('fr-FR')} F</div>`
                  : ''
              }</td>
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
                  <th>Palier / Règle & Ajustements</th>
                  <th class="right">Montant Frais / Jour</th>
                  <th class="right">Montant Salaire / Jour</th>
                </tr>
              </thead>
              <tbody>${lignesFeuilleHtml}</tbody>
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
    @page { size: A4 portrait; margin: 9mm; }
    * { box-sizing: border-box; }
    body { font-family: "Segoe UI", Roboto, Helvetica, Arial, sans-serif; color: #0f172a; font-size: 11.5px; margin: 0; }
    .doc-header { display: flex; justify-content: space-between; border-bottom: 2.5px solid #0f172a; padding-bottom: 8px; margin-bottom: 10px; gap: 10px; }
    .brand-tag { display: inline-block; background: #0f172a; color: #fff; font-size: 9px; font-weight: 800; padding: 2px 7px; border-radius: 3px; text-transform: uppercase; }
    .doc-title { font-size: 17px; font-weight: 900; text-transform: uppercase; margin: 3px 0; }
    .meta-box { text-align: right; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 6px; padding: 6px 9px; font-size: 10.5px; }
    .kpi-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 7px; margin-bottom: 10px; }
    .kpi-card { border: 1px solid #cbd5e1; border-radius: 6px; padding: 6px 8px; background: #f8fafc; }
    .kpi-card.highlight { background: #fffbeb; border-color: #d97706; }
    .kpi-label { font-size: 8.5px; font-weight: 800; text-transform: uppercase; color: #475569; display: block; }
    .kpi-value { font-size: 13.5px; font-weight: 900; font-family: monospace; }
    .section-title { font-size: 11px; font-weight: 900; text-transform: uppercase; background: #f1f5f9; border-left: 4px solid #059669; padding: 5px 8px; margin: 10px 0 6px; }
    .page-break-sheet { page-break-before: always; break-before: page; }
    .driver-sheet-header { display: flex; justify-content: space-between; background: #eff6ff; border: 1px solid #bfdbfe; border-left: 4px solid #1d4ed8; border-radius: 6px; padding: 5px 9px; margin-bottom: 5px; font-size: 11px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 10px; font-size: 10.5px; }
    th { background: #0f172a; color: #fff; font-size: 8.5px; text-transform: uppercase; padding: 5px 6px; border: 1px solid #0f172a; text-align: left; }
    td { padding: 4.5px 6px; border: 1px solid #e2e8f0; vertical-align: top; }
    tfoot td { background: #ecfdf5; border: 1px solid #a7f3d0; font-weight: 900; color: #064e3b; }
    .right { text-align: right; } .center { text-align: center; } .mono { font-family: monospace; } .bold { font-weight: 800; } .uppercase { text-transform: uppercase; }
    .text-emerald { color: #047857; font-weight: 800; } .text-purple { color: #6d28d9; font-weight: 800; }
    .total-cell { background: #fef3c7 !important; color: #78350f; font-weight: 900; }
    .sub-note { font-size: 8.5px; color: #475569; margin-top: 1px; }
    .no-print-bar { text-align: center; padding: 10px; background: #f1f5f9; margin-bottom: 10px; }
    @media print { .no-print-bar { display: none !important; } }
  </style>
</head>
<body>
  <div class="no-print-bar"><button onclick="window.print()">🖨️ Imprimer / PDF</button></div>
  <div class="doc-header">
    <div>
      <span class="brand-tag">4TS Suite Manager • Module ${echapperHtml(moduleActuel)}</span>
      <h1 class="doc-title">État Actualisé des Livreurs — Challenge</h1>
      <div><strong>Challenge :</strong> ${nomChallengeStr} | <strong>Période :</strong> ${echapperHtml(periodeDebutStr)} → ${echapperHtml(periodeFinStr)}</div>
      <div><strong>Périmètre :</strong> ${livreurFiltreLabel} | <strong>Commandes :</strong> ${Number(etatChallengeCalcule.totalCommandesPeriode || 0)}</div>
    </div>
    <div class="meta-box">
      <div class="bold">${nomEntrepriseAffiche}</div>
      <div><strong>Édité le :</strong> ${echapperHtml(dateEditionStr)}</div>
    </div>
  </div>
  <div class="kpi-grid">
    <div class="kpi-card"><span class="kpi-label">Cumul Frais</span><span class="kpi-value">${Number(etatChallengeCalcule.totalFraisPeriode || 0).toLocaleString('fr-FR')} F</span></div>
    <div class="kpi-card"><span class="kpi-label">Rémunération + Ajust.</span><span class="kpi-value">${Number(etatChallengeCalcule.totalSalairePeriode || 0).toLocaleString('fr-FR')} F</span></div>
    <div class="kpi-card"><span class="kpi-label">Primes Exceptionnelles</span><span class="kpi-value">+${Number(etatChallengeCalcule.totalPrimesExceptionnelles || 0).toLocaleString('fr-FR')} F</span></div>
    <div class="kpi-card highlight"><span class="kpi-label">Total Général</span><span class="kpi-value">${Number(etatChallengeCalcule.totalGeneralPeriode || 0).toLocaleString('fr-FR')} F</span></div>
  </div>
  <div class="section-title">1. Synthèse Consolidée par Livreur</div>
  <table>
    <thead>
      <tr><th>#</th><th>Livreur</th><th class="center">Jours</th><th class="center">Cmd</th><th class="right">Frais</th><th class="right">Base</th><th class="right">Gratif./Ajust.</th><th class="right">Prime Exc.</th><th class="right">Total</th></tr>
    </thead>
    <tbody>${lignesResumeHtml || '<tr><td colspan="9" class="center">Aucune donnée.</td></tr>'}</tbody>
  </table>
  <div class="section-title">2. Détail par Livreur</div>
  ${feuillesParLivreurHtml || ''}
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

  const ouvrirEtatChallengeActualise = useCallback(
    (challengeItem) => {
      if (!permissions.lecture) {
        afficherNotif('Accès refusé.', 'erreur', 'Accès refusé');
        return;
      }
      setChallengeEtatActuel(challengeItem);
      setFiltreLivreurEtat('TOUS');
      setModalFiltreLivreurEtatOuverte(false);
      setRechercheFiltreLivreurEtat('');
      synchroniserCommandesLivraisonTempsReel(true);
      synchroniserAjustementsLivreurs(true);
    },
    [permissions.lecture, synchroniserCommandesLivraisonTempsReel, synchroniserAjustementsLivreurs]
  );

  const ouvrirModaleSimulation = useCallback(
    (challengeRef = null) => {
      const ref = challengeRef || nouveauChallenge;
      const modeInit = ref.type_commission || 'INTERVALLES_JOUR';
      const valInit = Number(ref.valeur_commission) || 0;
      const intInit = normaliserIntervalles(ref.intervalles_journaliers);
      const primesInit = normaliserPrimesExceptionnelles(ref.primes_exceptionnelles);

      setModeSimulation(modeInit);
      setValeurSimFixe(valInit);
      setIntervallesSimulation(intInit);
      setPrimesSimulation(primesInit);
      setSnapshotSimulationInitial(
        JSON.stringify({
          modeSimulation: modeInit,
          valeurSimFixe: valInit,
          intervallesSimulation: intInit,
          primesSimulation: primesInit,
        })
      );
      setModalSimulationOuverte(true);
    },
    [nouveauChallenge, normaliserIntervalles, normaliserPrimesExceptionnelles]
  );

  const aChangeSimulation = useMemo(() => {
    const courant = JSON.stringify({
      modeSimulation,
      valeurSimFixe: Number(valeurSimFixe) || 0,
      intervallesSimulation: normaliserIntervalles(intervallesSimulation),
      primesSimulation: normaliserPrimesExceptionnelles(primesSimulation),
    });
    return courant !== snapshotSimulationInitial;
  }, [
    modeSimulation,
    valeurSimFixe,
    intervallesSimulation,
    primesSimulation,
    snapshotSimulationInitial,
    normaliserIntervalles,
    normaliserPrimesExceptionnelles,
  ]);

  const appliquerSimulationAuChallenge = () => {
    if (!aChangeSimulation) return;
    if (challengeEnEdition && !permissions.modification) return;
    if (!challengeEnEdition && !permissions.creation) return;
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

    if (cible === 'SIM') setIntervallesSimulation(nouvelleListe);
    else setNouveauChallenge({ ...nouveauChallenge, intervalles_journaliers: nouvelleListe });
  };

  const modifierIntervalleJournalier = (idTranche, champ, valeur, cible = 'FORM') => {
    const source = cible === 'SIM' ? intervallesSimulation : nouveauChallenge.intervalles_journaliers;
    const tranchesActuelles = normaliserIntervalles(source);
    const maj = tranchesActuelles.map((t) => {
      if (t.id !== idTranche) return t;
      if (champ === 'max') return { ...t, max: valeur === '' ? '' : Number(valeur) };
      return { ...t, [champ]: valeur === '' ? 0 : Number(valeur) };
    });

    if (cible === 'SIM') setIntervallesSimulation(maj);
    else setNouveauChallenge({ ...nouveauChallenge, intervalles_journaliers: maj });
  };

  const supprimerIntervalleJournalier = (idTranche, cible = 'FORM') => {
    const source = cible === 'SIM' ? intervallesSimulation : nouveauChallenge.intervalles_journaliers;
    const tranchesActuelles = normaliserIntervalles(source);
    if (tranchesActuelles.length <= 1) return;
    const filtre = tranchesActuelles.filter((t) => t.id !== idTranche);
    if (cible === 'SIM') setIntervallesSimulation(filtre);
    else setNouveauChallenge({ ...nouveauChallenge, intervalles_journaliers: filtre });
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
    if (cible === 'SIM') setPrimesSimulation(nouvelleListe);
    else setNouveauChallenge({ ...nouveauChallenge, primes_exceptionnelles: nouvelleListe });
  };

  const modifierPrimeExceptionnelle = (idPrime, champ, valeur, cible = 'FORM') => {
    const source = cible === 'SIM' ? primesSimulation : nouveauChallenge.primes_exceptionnelles;
    const primesActuelles = normaliserPrimesExceptionnelles(source);
    const maj = primesActuelles.map((p) => {
      if (p.id !== idPrime) return p;
      if (champ === 'cumul_max') return { ...p, cumul_max: valeur === '' ? '' : Number(valeur) };
      return { ...p, [champ]: valeur === '' ? 0 : Number(valeur) };
    });
    if (cible === 'SIM') setPrimesSimulation(maj);
    else setNouveauChallenge({ ...nouveauChallenge, primes_exceptionnelles: maj });
  };

  const supprimerPrimeExceptionnelle = (idPrime, cible = 'FORM') => {
    const source = cible === 'SIM' ? primesSimulation : nouveauChallenge.primes_exceptionnelles;
    const primesActuelles = normaliserPrimesExceptionnelles(source);
    const filtre = primesActuelles.filter((p) => p.id !== idPrime);
    if (cible === 'SIM') setPrimesSimulation(filtre);
    else setNouveauChallenge({ ...nouveauChallenge, primes_exceptionnelles: filtre });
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
    if (modeSimulation === 'INTERVALLES_JOUR') return resultatTrancheJour.salaire * nombreJours;
    const valComm = parseFloat(valeurSimFixe) || 0;
    if (modeSimulation === 'POURCENTAGE') return (totalFraisLivraisonSimulation * valComm) / 100;
    return valComm * volumeTotalPeriode;
  };

  const resultatPrimeSimulation = calculerPrimeExceptionnelleGlobale(
    parseFloat(cumulGlobalTest) || 0,
    primesSimulation
  );

  const aChangeChallenge = useMemo(() => {
    if (!String(nouveauChallenge.nom_challenge || '').trim()) return false;
    const courant = normaliserSnapshotChallenge(nouveauChallenge);
    if (!challengeEnEdition) return true;
    return courant !== snapshotChallengeInitial;
  }, [nouveauChallenge, challengeEnEdition, snapshotChallengeInitial]);

  const enregistrerChallenge = async (e) => {
    e.preventDefault();
    if (enTrainDeSauvegarder || !aChangeChallenge) return;

    if (challengeEnEdition && !permissions.modification) return;
    if (!challengeEnEdition && !permissions.creation) return;

    const tranchesValides = normaliserIntervalles(nouveauChallenge.intervalles_journaliers);
    const primesValides = normaliserPrimesExceptionnelles(nouveauChallenge.primes_exceptionnelles);

    setEnTrainDeSauvegarder(true);
    try {
      let userIdAuth = null;
      try {
        const { data: authData } = await supabase.auth.getUser();
        if (authData?.user?.id) userIdAuth = authData.user.id;
      } catch (eAuth) {}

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
        afficherNotif('Challenge commercial mis à jour avec succès.', 'succes', 'Mise à jour réussie');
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
        afficherNotif('Challenge commercial enregistré avec succès.', 'succes', 'Enregistrement validé');
      }
    } catch (err) {
      afficherNotif(formaterErreurSupabase(err), 'erreur', 'Erreur d’enregistrement');
    } finally {
      setEnTrainDeSauvegarder(false);
    }
  };

  const reinitialiserFormulaireChallenge = useCallback(() => {
    const initial = {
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
    };
    setChallengeEnEdition(null);
    setStatutSelectionnePourAffichage(null);
    setNouveauChallenge(initial);
    setSnapshotChallengeInitial(normaliserSnapshotChallenge(initial));
  }, [moduleActuel, dateDuJourStr, rolesDefautModuleActuel]);

  const ouvrirModaleNouveauChallenge = useCallback(() => {
    if (enTrainDeSauvegarder || !permissions.creation) return;
    reinitialiserFormulaireChallenge();
    setModalChallengeOuverte(true);
    if (navigator.onLine) synchroniserPersonnelEtRolesTempsReel();
  }, [
    enTrainDeSauvegarder,
    permissions.creation,
    reinitialiserFormulaireChallenge,
    synchroniserPersonnelEtRolesTempsReel,
  ]);

  const ouvrirEdition = useCallback(
    (item) => {
      if (enTrainDeSauvegarder || !permissions.modification) return;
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

      const nextForm = {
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
      };
      setNouveauChallenge(nextForm);
      setSnapshotChallengeInitial(normaliserSnapshotChallenge(nextForm));
      setModalChallengeOuverte(true);
      if (navigator.onLine) synchroniserPersonnelEtRolesTempsReel();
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
    if (!challengeEnEdition || !permissions.suppression) return;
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
      afficherNotif(formaterErreurSupabase(err), 'erreur', 'Erreur');
    } finally {
      setEnTrainDeSauvegarder(false);
    }
  };

  const supprimerChallenge = () => {
    if (enTrainDeSauvegarder || !challengeEnEdition || !permissions.suppression) return;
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
      <span className="text-slate-500">↕</span>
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
    return Boolean(r && s && r === s);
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
      setNouveauChallenge({
        ...nouveauChallenge,
        employes_concernes: [...new Set([...nouveauChallenge.employes_concernes, ...idsCibles])],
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
    <div className="space-y-2.5 text-[11px] font-sans text-slate-900">
      {modalNotification && (
        <div className="fixed inset-0 bg-slate-950/65 flex items-center justify-center z-60 p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-sm overflow-hidden p-5 space-y-4 text-center">
            <div
              className={`mx-auto flex items-center justify-center h-12 w-12 rounded-full text-xl font-black ${
                modalNotification.type === 'erreur'
                  ? 'bg-rose-100 text-rose-700'
                  : modalNotification.type === 'succes'
                    ? 'bg-emerald-100 text-emerald-700'
                    : 'bg-sky-100 text-sky-700'
              }`}
            >
              {modalNotification.type === 'erreur' ? '⚠️' : modalNotification.type === 'succes' ? '✅' : 'ℹ️'}
            </div>
            <div className="space-y-1">
              <h3 className="font-black text-slate-900 text-sm uppercase">{modalNotification.titre}</h3>
              <p className="text-slate-700 font-medium text-xs leading-relaxed break-words">
                {modalNotification.message}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setModalNotification(null)}
              className="w-full py-2.5 px-4 bg-orange-600 hover:bg-orange-700 text-white font-black text-xs uppercase rounded-xl cursor-pointer"
            >
              OK
            </button>
          </div>
        </div>
      )}

      {modalConfirmation && (
        <div className="fixed inset-0 bg-slate-950/65 flex items-center justify-center z-70 p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-sm overflow-hidden p-5 space-y-4 text-center">
            <div className="mx-auto flex items-center justify-center h-12 w-12 rounded-full bg-amber-100 text-amber-700 text-xl font-black">
              ❓
            </div>
            <div className="space-y-1">
              <h3 className="font-black text-slate-900 text-sm uppercase">{modalConfirmation.titre}</h3>
              <p className="text-slate-700 font-medium text-xs leading-relaxed">
                {modalConfirmation.message}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setModalConfirmation(null)}
                className="py-2.5 px-4 bg-slate-200 hover:bg-slate-300 text-slate-900 font-black text-xs uppercase rounded-xl cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={modalConfirmation.onConfirm}
                className="py-2.5 px-4 bg-rose-600 hover:bg-rose-700 text-white font-black text-xs uppercase rounded-xl cursor-pointer"
              >
                Confirmer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODALE : GRATIFICATION & AJUSTEMENT LIVREUR */}
      {modalAjustementOuverte && (permissions.creation || permissions.modification) && (
        <div className="fixed inset-0 bg-slate-950/70 flex items-center justify-center z-60 p-3 sm:p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-amber-400 w-full max-w-3xl max-h-[92vh] overflow-y-auto p-4 sm:p-5 space-y-3.5 text-slate-900">
            <div className="flex justify-between items-center border-b border-slate-200 pb-2.5">
              <div>
                <h4 className="font-black text-slate-900 uppercase text-xs sm:text-sm">
                  🎁 Gratification & Ajustement Livreur [{moduleActuel}]
                </h4>
                <p className="text-[10px] text-slate-700 font-medium">
                  Ajout à la volée ou correction de frais/salaire sans modifier les commandes saisies.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSousModaleAjustement(null);
                  setModalAjustementOuverte(false);
                }}
                className="bg-slate-200 hover:bg-slate-300 text-slate-900 font-black px-3 py-1 rounded-xl text-[10px] uppercase cursor-pointer"
              >
                ✕ Fermer
              </button>
            </div>

            <form
              onSubmit={enregistrerAjustementLivreur}
              className="space-y-2.5 bg-amber-50 border border-amber-300 rounded-xl p-3"
            >
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div>
                  <label className="block text-[9px] font-bold uppercase text-slate-800 mb-0.5">
                    Livreur *
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setRechercheLivreurModale('');
                      setSousModaleAjustement('LIVREUR');
                    }}
                    className="w-full bg-white hover:bg-amber-50 border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-extrabold uppercase text-slate-900 flex items-center justify-between gap-2 cursor-pointer text-left"
                  >
                    <span className="truncate">{formAjustement.livreur_nom || 'Choisir un livreur'}</span>
                    <span className="text-slate-600 text-[10px]">▾</span>
                  </button>
                </div>

                <div>
                  <label className="block text-[9px] font-bold uppercase text-slate-800 mb-0.5">
                    Date * ({formaterDateAffichage(formAjustement.date_ajustement)})
                  </label>
                  <input
                    type="date"
                    required
                    value={formAjustement.date_ajustement}
                    onChange={(e) =>
                      setFormAjustement({ ...formAjustement, date_ajustement: e.target.value })
                    }
                    className="w-full bg-white border border-slate-300 rounded-lg px-2 py-1.5 text-xs font-bold text-slate-900"
                  />
                </div>

                <div>
                  <label className="block text-[9px] font-bold uppercase text-slate-800 mb-0.5">
                    Type *
                  </label>
                  <button
                    type="button"
                    onClick={() => setSousModaleAjustement('TYPE')}
                    className="w-full bg-white hover:bg-amber-50 border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-bold text-slate-900 flex items-center justify-between gap-2 cursor-pointer text-left"
                  >
                    <span className="truncate">{labelTypeAjustementActuel}</span>
                    <span className="text-slate-600 text-[10px]">▾</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div>
                  <label className="block text-[9px] font-bold uppercase text-slate-800 mb-0.5">
                    Challenge lié
                  </label>
                  <button
                    type="button"
                    onClick={() => setSousModaleAjustement('CHALLENGE')}
                    className="w-full bg-white hover:bg-amber-50 border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-bold text-slate-900 flex items-center justify-between gap-2 cursor-pointer text-left"
                  >
                    <span className="truncate">{labelChallengeLieActuel}</span>
                    <span className="text-slate-600 text-[10px]">▾</span>
                  </button>
                </div>

                <div>
                  <label className="block text-[9px] font-bold uppercase text-slate-800 mb-0.5">
                    Montant (F CFA) *
                  </label>
                  <input
                    type="number"
                    step="1"
                    required
                    value={formAjustement.montant}
                    onFocus={(e) => e.target.select()}
                    onChange={(e) =>
                      setFormAjustement({ ...formAjustement, montant: e.target.value })
                    }
                    placeholder={
                      formAjustement.type_ajustement === 'GRATIFICATION'
                        ? 'Ex: 2000'
                        : 'Ex: 1500 ou -1000'
                    }
                    className="w-full bg-white border border-amber-400 rounded-lg px-2 py-1.5 text-xs font-mono font-black text-slate-900"
                  />
                </div>

                <div>
                  <label className="block text-[9px] font-bold uppercase text-slate-800 mb-0.5">
                    Motif
                  </label>
                  <input
                    type="text"
                    value={formAjustement.motif}
                    onFocus={(e) => e.target.select()}
                    onChange={(e) =>
                      setFormAjustement({ ...formAjustement, motif: e.target.value })
                    }
                    placeholder="Ex: Performance, erreur saisie..."
                    className="w-full bg-white border border-slate-300 rounded-lg px-2 py-1.5 text-xs font-medium text-slate-900"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="text-[10px] font-bold text-slate-800">
                  {ajustementEnEditionId ? (
                    <span className="text-blue-900 bg-blue-100 border border-blue-300 px-2 py-0.5 rounded-lg">
                      ✏️ Mode modification de ligne sélectionnée
                    </span>
                  ) : (
                    <span>Astuce : cliquez sur une ligne de l’historique pour la modifier.</span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  {ajustementEnEditionId && (
                    <button
                      type="button"
                      disabled={enTrainDeSauvegarder}
                      onClick={() => reinitialiserFormAjustement(challengeEtatActuel, formAjustement.livreur_nom)}
                      className="bg-slate-200 hover:bg-slate-300 text-slate-900 font-black px-3 py-1.5 rounded-xl text-xs uppercase cursor-pointer"
                    >
                      Annuler modif.
                    </button>
                  )}
                  <button
                    type="submit"
                    disabled={enTrainDeSauvegarder || !aChangeAjustement}
                    className="bg-amber-600 hover:bg-amber-700 disabled:bg-slate-300 disabled:text-slate-600 disabled:cursor-not-allowed text-white font-black px-4 py-1.5 rounded-xl text-xs uppercase cursor-pointer transition"
                  >
                    {enTrainDeSauvegarder
                      ? 'Enregistrement...'
                      : ajustementEnEditionId
                        ? '✓ Mettre à jour l’ajustement'
                        : '+ Enregistrer l’ajustement'}
                  </button>
                </div>
              </div>
            </form>

            <div className="space-y-2">
              <div className="flex justify-between items-center gap-2">
                <span className="font-black text-slate-900 uppercase text-[10px]">
                  Historique récent ({ajustementsModaleFiltres.length})
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setRechercheLivreurModale('');
                    setSousModaleAjustement('FILTRE_LIVREUR');
                  }}
                  className="bg-white hover:bg-slate-50 border border-slate-300 text-slate-900 rounded-lg px-3 py-1 text-[10px] font-extrabold uppercase flex items-center gap-1.5 cursor-pointer"
                >
                  <span>
                    {filtreAjustementLivreur === 'TOUS'
                      ? 'Tous les livreurs'
                      : filtreAjustementLivreur}
                  </span>
                  <span className="text-slate-600">▾</span>
                </button>
              </div>

              <div className="border border-slate-300 rounded-xl overflow-x-auto max-h-60 overflow-y-auto bg-white">
                <table className="w-full text-left text-[10.5px]">
                  <thead className="bg-slate-900 text-white uppercase text-[9px] sticky top-0 z-10">
                    <tr>
                      <th className="p-2">Date</th>
                      <th className="p-2">Livreur</th>
                      <th className="p-2">Type</th>
                      <th className="p-2 text-right">Montant</th>
                      <th className="p-2">Motif</th>
                      {(permissions.modification || permissions.suppression) && (
                        <th className="p-2 text-right">Actions</th>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 bg-white text-slate-900">
                    {ajustementsModaleFiltres.length === 0 ? (
                      <tr>
                        <td
                          colSpan={permissions.modification || permissions.suppression ? 6 : 5}
                          className="p-4 text-center text-slate-700 font-semibold italic bg-white"
                        >
                          Aucun ajustement enregistré.
                        </td>
                      </tr>
                    ) : (
                      ajustementsModaleFiltres.map((aj) => {
                        const estSelectionnee = ajustementEnEditionId === aj.id;
                        return (
                          <tr
                            key={aj.id}
                            onClick={() => {
                              if (permissions.modification) chargerAjustementPourEdition(aj);
                            }}
                            className={`transition ${
                              estSelectionnee ? 'bg-amber-100' : 'bg-white hover:bg-slate-100'
                            } ${permissions.modification ? 'cursor-pointer' : ''}`}
                          >
                            <td className="p-2 font-mono font-bold text-slate-900 whitespace-nowrap">
                              {formaterDateAffichage(aj.date_ajustement)}
                            </td>
                            <td className="p-2 font-extrabold uppercase text-blue-950 whitespace-nowrap">
                              {aj.livreur_nom}
                            </td>
                            <td className="p-2 font-bold text-[9.5px] text-slate-800 whitespace-nowrap">
                              {aj.type_ajustement}
                            </td>
                            <td className="p-2 text-right font-mono font-black text-slate-950 whitespace-nowrap">
                              {Number(aj.montant) >= 0 ? '+' : ''}
                              {Number(aj.montant || 0).toLocaleString('fr-FR')} F
                            </td>
                            <td className="p-2 text-slate-800 font-medium">{aj.motif || '-'}</td>
                            {(permissions.modification || permissions.suppression) && (
                              <td
                                className="p-2 text-right whitespace-nowrap space-x-1.5"
                                onClick={(e) => e.stopPropagation()}
                              >
                                {permissions.modification && (
                                  <button
                                    type="button"
                                    onClick={() => chargerAjustementPourEdition(aj)}
                                    className="bg-blue-100 hover:bg-blue-200 text-blue-950 border border-blue-300 px-2 py-0.5 rounded font-black text-[9.5px] cursor-pointer"
                                  >
                                    ✏️ Modifier
                                  </button>
                                )}
                                {permissions.suppression && (
                                  <button
                                    type="button"
                                    onClick={() => demanderSuppressionAjustement(aj)}
                                    className="bg-rose-100 hover:bg-rose-200 text-rose-900 border border-rose-300 px-2 py-0.5 rounded font-black text-[9.5px] cursor-pointer"
                                  >
                                    ✕ Suppr.
                                  </button>
                                )}
                              </td>
                            )}
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {sousModaleAjustement && (
              <div className="fixed inset-0 bg-slate-950/75 flex items-center justify-center z-70 p-4">
                <div className="bg-white rounded-2xl shadow-2xl border border-slate-300 w-full max-w-md max-h-[82vh] flex flex-col overflow-hidden text-slate-900">
                  <div className="flex justify-between items-center px-4 py-3 border-b border-slate-200 bg-slate-50">
                    <h5 className="font-black text-xs uppercase text-slate-900">
                      {sousModaleAjustement === 'LIVREUR' && '🛵 Choisir un livreur'}
                      {sousModaleAjustement === 'FILTRE_LIVREUR' && '🔎 Filtrer l’historique par livreur'}
                      {sousModaleAjustement === 'TYPE' && '🏷️ Choisir le type d’ajustement'}
                      {sousModaleAjustement === 'CHALLENGE' && '🏆 Choisir le challenge lié'}
                    </h5>
                    <button
                      type="button"
                      onClick={() => setSousModaleAjustement(null)}
                      className="bg-slate-200 hover:bg-slate-300 text-slate-900 font-black px-2.5 py-1 rounded-lg text-[10px] uppercase cursor-pointer"
                    >
                      ✕
                    </button>
                  </div>

                  {(sousModaleAjustement === 'LIVREUR' ||
                    sousModaleAjustement === 'FILTRE_LIVREUR') && (
                    <div className="p-3 border-b border-slate-200 bg-white">
                      <input
                        type="text"
                        autoFocus
                        value={rechercheLivreurModale}
                        onChange={(e) => setRechercheLivreurModale(e.target.value)}
                        placeholder="Rechercher ou saisir un livreur..."
                        className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3 py-1.5 text-xs font-bold uppercase text-slate-900 outline-none focus:border-amber-500"
                      />
                    </div>
                  )}

                  <div className="p-3 overflow-y-auto space-y-1.5 flex-1 bg-white">
                    {sousModaleAjustement === 'LIVREUR' && (
                      <>
                        {rechercheLivreurModale.trim() !== '' &&
                          !livreursFiltresModale.includes(
                            normaliserTexteRole(rechercheLivreurModale)
                          ) && (
                            <button
                              type="button"
                              onClick={() => {
                                setFormAjustement({
                                  ...formAjustement,
                                  livreur_nom: normaliserTexteRole(rechercheLivreurModale),
                                });
                                setSousModaleAjustement(null);
                              }}
                              className="w-full text-left px-3 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-300 font-extrabold text-xs uppercase text-amber-950 cursor-pointer"
                            >
                              + Utiliser « {normaliserTexteRole(rechercheLivreurModale)} »
                            </button>
                          )}
                        {livreursFiltresModale.length === 0 ? (
                          <div className="p-4 text-center text-slate-600 text-xs font-semibold">
                            Aucun livreur trouvé.
                          </div>
                        ) : (
                          livreursFiltresModale.map((nom) => {
                            const actif = formAjustement.livreur_nom === nom;
                            return (
                              <button
                                key={nom}
                                type="button"
                                onClick={() => {
                                  setFormAjustement({ ...formAjustement, livreur_nom: nom });
                                  setSousModaleAjustement(null);
                                }}
                                className={`w-full text-left px-3 py-2 rounded-xl border text-xs font-extrabold uppercase flex justify-between items-center cursor-pointer ${
                                  actif
                                    ? 'bg-amber-600 text-white border-amber-700'
                                    : 'bg-slate-50 hover:bg-slate-100 text-slate-900 border-slate-200'
                                }`}
                              >
                                <span>🛵 {nom}</span>
                                {actif && <span>✓</span>}
                              </button>
                            );
                          })
                        )}
                      </>
                    )}

                    {sousModaleAjustement === 'FILTRE_LIVREUR' && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setFiltreAjustementLivreur('TOUS');
                            setSousModaleAjustement(null);
                          }}
                          className={`w-full text-left px-3 py-2 rounded-xl border text-xs font-extrabold uppercase flex justify-between items-center cursor-pointer ${
                            filtreAjustementLivreur === 'TOUS'
                              ? 'bg-slate-900 text-white border-slate-900'
                              : 'bg-slate-50 hover:bg-slate-100 text-slate-900 border-slate-200'
                          }`}
                        >
                          <span>Tous les livreurs</span>
                          {filtreAjustementLivreur === 'TOUS' && <span>✓</span>}
                        </button>
                        {livreursFiltresModale.map((nom) => {
                          const actif = filtreAjustementLivreur === nom;
                          return (
                            <button
                              key={nom}
                              type="button"
                              onClick={() => {
                                setFiltreAjustementLivreur(nom);
                                setSousModaleAjustement(null);
                              }}
                              className={`w-full text-left px-3 py-2 rounded-xl border text-xs font-extrabold uppercase flex justify-between items-center cursor-pointer ${
                                actif
                                  ? 'bg-slate-900 text-white border-slate-900'
                                  : 'bg-slate-50 hover:bg-slate-100 text-slate-900 border-slate-200'
                              }`}
                            >
                              <span>🛵 {nom}</span>
                              {actif && <span>✓</span>}
                            </button>
                          );
                        })}
                      </>
                    )}

                    {sousModaleAjustement === 'TYPE' &&
                      TYPES_AJUSTEMENT_OPTIONS.map((opt) => {
                        const actif = formAjustement.type_ajustement === opt.value;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => {
                              setFormAjustement({ ...formAjustement, type_ajustement: opt.value });
                              setSousModaleAjustement(null);
                            }}
                            className={`w-full text-left p-3 rounded-xl border flex justify-between items-center cursor-pointer ${
                              actif
                                ? 'bg-amber-600 text-white border-amber-700'
                                : 'bg-slate-50 hover:bg-slate-100 text-slate-900 border-slate-200'
                            }`}
                          >
                            <div>
                              <div className="font-black text-xs">{opt.label}</div>
                              <div
                                className={`text-[10px] ${
                                  actif ? 'text-amber-100' : 'text-slate-700'
                                }`}
                              >
                                {opt.desc}
                              </div>
                            </div>
                            {actif && <span className="font-black">✓</span>}
                          </button>
                        );
                      })}

                    {sousModaleAjustement === 'CHALLENGE' && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setFormAjustement({ ...formAjustement, challenge_id: '' });
                            setSousModaleAjustement(null);
                          }}
                          className={`w-full text-left px-3 py-2.5 rounded-xl border text-xs font-extrabold flex justify-between items-center cursor-pointer ${
                            !formAjustement.challenge_id
                              ? 'bg-emerald-700 text-white border-emerald-800'
                              : 'bg-slate-50 hover:bg-slate-100 text-slate-900 border-slate-200'
                          }`}
                        >
                          <span>Tous les challenges du module</span>
                          {!formAjustement.challenge_id && <span>✓</span>}
                        </button>
                        {challenges.map((c) => {
                          const actif = String(formAjustement.challenge_id) === String(c.id);
                          return (
                            <button
                              key={c.id}
                              type="button"
                              onClick={() => {
                                setFormAjustement({ ...formAjustement, challenge_id: String(c.id) });
                                setSousModaleAjustement(null);
                              }}
                              className={`w-full text-left px-3 py-2.5 rounded-xl border text-xs font-extrabold uppercase flex justify-between items-center cursor-pointer ${
                                actif
                                  ? 'bg-emerald-700 text-white border-emerald-800'
                                  : 'bg-slate-50 hover:bg-slate-100 text-slate-900 border-slate-200'
                              }`}
                            >
                              <span className="truncate">🏆 {c.nom_challenge}</span>
                              {actif && <span>✓</span>}
                            </button>
                          );
                        })}
                      </>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODALE : LISTE DES CHALLENGES EN COURS */}
      {modalListeChallengesEnCours && permissions.lecture && (
        <div className="fixed inset-0 bg-slate-950/70 flex items-center justify-center z-50 p-3 sm:p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-emerald-300 w-full max-w-3xl max-h-[88vh] overflow-y-auto p-4 sm:p-5 space-y-3.5 text-slate-900">
            <div className="flex justify-between items-center border-b border-slate-200 pb-2.5">
              <div>
                <h4 className="font-black text-slate-900 uppercase text-xs sm:text-sm">
                  📋 Challenges en Cours [{moduleActuel}] ({challengesEnCours.length})
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setModalListeChallengesEnCours(false)}
                className="bg-slate-200 hover:bg-slate-300 text-slate-900 font-black px-3 py-1 rounded-xl text-[10px] uppercase cursor-pointer"
              >
                ✕ Fermer
              </button>
            </div>
            {challengesEnCours.length === 0 ? (
              <div className="p-6 text-center bg-slate-50 border border-slate-200 rounded-xl text-slate-700 font-bold text-xs">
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
                      className="bg-slate-50 hover:bg-emerald-50 border border-slate-200 rounded-xl p-3 flex flex-wrap justify-between items-center gap-3 transition"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-black text-slate-900 uppercase text-xs">
                            🏆 {item.nom_challenge}
                          </span>
                          <span className="bg-emerald-100 text-emerald-900 border border-emerald-300 px-2 py-0.5 rounded-full font-black text-[9px] uppercase">
                            En cours
                          </span>
                        </div>
                        <div className="text-[10px] text-slate-700 font-semibold flex flex-wrap gap-x-3 gap-y-0.5">
                          <span>
                            Période :{' '}
                            <strong className="font-mono text-slate-900">
                              {formaterDateAffichage(item.date_debut)} → {formaterDateAffichage(item.date_fin)}
                            </strong>
                          </span>
                          <span>
                            Rémunération :{' '}
                            <strong className="text-emerald-800">
                              {item.type_commission === 'INTERVALLES_JOUR'
                                ? `${tranchesItem.length} paliers / jour`
                                : `${item.valeur_commission} ${item.type_commission === 'POURCENTAGE' ? '%' : 'F CFA'}`}
                            </strong>
                          </span>
                          <span>
                            Primes cumul : <strong className="text-purple-800">{primesItem.length}</strong>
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
                          className="bg-emerald-700 hover:bg-emerald-800 text-white font-black px-3 py-1.5 rounded-lg text-[10px] uppercase cursor-pointer"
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
                            className="bg-slate-200 hover:bg-slate-300 text-slate-900 font-black px-2.5 py-1.5 rounded-lg text-[10px] uppercase cursor-pointer"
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
        <div className="fixed inset-0 bg-slate-950/70 flex items-center justify-center z-50 p-2.5 sm:p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-emerald-400 w-full max-w-4xl max-h-[92vh] overflow-y-auto p-3.5 sm:p-5 space-y-3.5 text-slate-900">
            <div className="flex flex-wrap justify-between items-start gap-2 border-b border-slate-200 pb-2.5">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="bg-emerald-100 text-emerald-950 border border-emerald-300 px-2 py-0.5 rounded-full font-black text-[9px] uppercase">
                    ⚡ ÉTAT ACTUALISÉ TEMPS RÉEL
                  </span>
                  <span className="font-mono text-[10px] font-bold text-slate-700">
                    Période : {formaterDateAffichage(challengeEtatActuel.date_debut)} →{' '}
                    {formaterDateAffichage(challengeEtatActuel.date_fin)}
                  </span>
                </div>
                <h4 className="font-black text-slate-900 uppercase text-sm">
                  🏆 {challengeEtatActuel.nom_challenge}
                </h4>
              </div>

              <div className="flex items-center gap-1.5 flex-wrap">
                {(permissions.creation || permissions.modification) && (
                  <button
                    type="button"
                    onClick={() =>
                      ouvrirModaleAjustement(
                        challengeEtatActuel,
                        filtreLivreurEtat !== 'TOUS' ? filtreLivreurEtat : ''
                      )
                    }
                    className="bg-amber-600 hover:bg-amber-700 text-white font-black px-3 py-1.5 rounded-xl text-[10px] uppercase cursor-pointer"
                  >
                    🎁 Gratification / Ajustement
                  </button>
                )}
                <button
                  type="button"
                  onClick={imprimerEtatActualiseProfessionnel}
                  className="bg-slate-900 hover:bg-slate-800 text-white font-black px-3 py-1.5 rounded-xl text-[10px] uppercase cursor-pointer"
                >
                  🖨️ Imprimer
                </button>
                <button
                  type="button"
                  disabled={chargementCommandesChallenge}
                  onClick={() => {
                    synchroniserCommandesLivraisonTempsReel(false);
                    synchroniserAjustementsLivreurs(false);
                  }}
                  className="bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white font-black px-3 py-1.5 rounded-xl text-[10px] uppercase cursor-pointer"
                >
                  {chargementCommandesChallenge ? '⏳' : '🔄'} Actualiser
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setModalFiltreLivreurEtatOuverte(false);
                    setChallengeEtatActuel(null);
                  }}
                  className="bg-slate-200 hover:bg-slate-300 text-slate-900 font-black px-3 py-1.5 rounded-xl text-[10px] uppercase cursor-pointer"
                >
                  ✕ Fermer
                </button>
              </div>
            </div>

            <div className="flex flex-wrap justify-between items-center gap-2 bg-slate-50 p-2.5 rounded-xl border border-slate-200">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-black text-[9.5px] uppercase text-slate-800">
                  Filtrer livreur :
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setRechercheFiltreLivreurEtat('');
                    setModalFiltreLivreurEtatOuverte(true);
                  }}
                  className="bg-white hover:bg-emerald-50 border border-emerald-400 rounded-lg px-3 py-1.5 font-extrabold text-xs text-slate-950 uppercase flex items-center gap-2 cursor-pointer"
                >
                  <span>
                    {filtreLivreurEtat === 'TOUS'
                      ? `Tous les livreurs (${etatChallengeCalcule.livreursDisponibles.length})`
                      : `🛵 ${filtreLivreurEtat}`}
                  </span>
                  <span className="text-emerald-800 text-[10px]">▾</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-[10px] font-black">
                <span className="text-blue-950 bg-blue-100 border border-blue-300 px-2 py-0.5 rounded-lg">
                  Cumul frais :{' '}
                  <strong className="font-mono">
                    {etatChallengeCalcule.totalFraisPeriode.toLocaleString('fr-FR')} F
                  </strong>
                </span>
                <span className="text-emerald-950 bg-emerald-100 border border-emerald-300 px-2 py-0.5 rounded-lg">
                  Rémun. + Ajust. :{' '}
                  <strong className="font-mono">
                    {etatChallengeCalcule.totalSalairePeriode.toLocaleString('fr-FR')} F
                  </strong>
                </span>
                <span className="text-purple-950 bg-purple-100 border border-purple-300 px-2 py-0.5 rounded-lg">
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

            <div className="overflow-x-auto border border-slate-200 rounded-xl bg-white">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-slate-900 text-white uppercase text-[9.5px] font-black">
                  <tr>
                    <th className="p-2.5">1. Date</th>
                    <th className="p-2.5">2. Nom du livreur</th>
                    <th className="p-2.5 text-right">3. Montant des frais de livraison</th>
                    <th className="p-2.5 text-right">4. Montant du salaire</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-[11px] bg-white text-slate-900">
                  {etatChallengeCalcule.lignesFiltrees.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="p-6 text-center text-slate-700 font-bold italic">
                        Aucune donnée trouvée sur la période sélectionnée pour ce challenge.
                      </td>
                    </tr>
                  ) : (
                    etatChallengeCalcule.lignesFiltrees.map((ligne) => (
                      <tr key={ligne.id} className="hover:bg-emerald-50 transition">
                        <td className="p-2.5 font-mono font-bold text-slate-900 whitespace-nowrap">
                          {formaterDateAffichage(ligne.date)}
                        </td>
                        <td className="p-2.5 font-black text-blue-950 uppercase">
                          <div>🛵 {ligne.livreur}</div>
                          <div className="text-[9px] font-bold text-slate-700 normal-case">
                            {ligne.nbCommandes} commande(s) • {ligne.palier}
                          </div>
                        </td>
                        <td className="p-2.5 text-right font-mono whitespace-nowrap">
                          <div className="font-extrabold text-slate-950">
                            {Number(ligne.montantFrais || 0).toLocaleString('fr-FR')} F
                          </div>
                          {ligne.ajustementFrais !== 0 && (
                            <div className="text-[9px] font-bold text-amber-800">
                              Ajust. frais : {ligne.ajustementFrais > 0 ? '+' : ''}
                              {Number(ligne.ajustementFrais).toLocaleString('fr-FR')} F
                            </div>
                          )}
                          <div className="text-[9px] font-bold text-blue-900">
                            Cumul frais : {Number(ligne.cumulFraisLivreur || 0).toLocaleString('fr-FR')} F
                          </div>
                        </td>
                        <td className="p-2.5 text-right font-mono whitespace-nowrap">
                          <div className="font-black text-emerald-800 text-xs">
                            {Number(ligne.montantSalaire || 0).toLocaleString('fr-FR')} F
                          </div>
                          {(ligne.gratification !== 0 || ligne.ajustementSalaire !== 0) && (
                            <div className="text-[9px] font-bold text-amber-900">
                              Gratif/Ajust. :{' '}
                              {ligne.gratification + ligne.ajustementSalaire > 0 ? '+' : ''}
                              {Number(ligne.gratification + ligne.ajustementSalaire).toLocaleString('fr-FR')} F
                            </div>
                          )}
                          <div className="text-[9px] font-bold text-emerald-950 bg-emerald-100 inline-block px-1.5 py-0.5 rounded border border-emerald-300 mt-0.5">
                            Cumul : {Number(ligne.cumulSalaireLivreur || 0).toLocaleString('fr-FR')} F
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {etatChallengeCalcule.resumeFiltre.length > 0 && (
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2">
                <span className="block font-black text-[10px] uppercase text-slate-900">
                  📌 Récapitulatif global par livreur
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                  {etatChallengeCalcule.resumeFiltre.map((res) => (
                    <div
                      key={res.livreur}
                      className="bg-white border border-slate-200 rounded-xl p-2.5 space-y-1"
                    >
                      <div className="flex justify-between items-center border-b border-slate-100 pb-1">
                        <span className="font-black text-blue-950 uppercase text-[10.5px] truncate">
                          🛵 {res.livreur}
                        </span>
                        <span className="text-[9px] font-bold bg-slate-100 text-slate-800 px-1.5 py-0.5 rounded border border-slate-200">
                          {res.joursActifs} j
                        </span>
                      </div>
                      <div className="flex justify-between text-[10px]">
                        <span className="text-slate-700 font-bold">Cumul global frais :</span>
                        <span className="font-mono font-extrabold text-slate-950">
                          {res.totalFrais.toLocaleString('fr-FR')} F
                        </span>
                      </div>
                      <div className="flex justify-between text-[10px]">
                        <span className="text-emerald-900 font-bold">Salaire standard :</span>
                        <span className="font-mono font-black text-emerald-800">
                          {res.cumulSalaireStandard.toLocaleString('fr-FR')} F
                        </span>
                      </div>
                      <div className="flex justify-between text-[10px]">
                        <span className="text-amber-900 font-bold">Gratifications / Ajust. :</span>
                        <span className="font-mono font-black text-amber-800">
                          {res.totalGratifications + res.totalAjustementsSalaire >= 0 ? '+' : ''}
                          {(res.totalGratifications + res.totalAjustementsSalaire).toLocaleString('fr-FR')} F
                        </span>
                      </div>
                      <div className="flex justify-between text-[10px]">
                        <span className="text-purple-900 font-bold">Prime exceptionnelle :</span>
                        <span className="font-mono font-black text-purple-800">
                          +{Number(res.primeExceptionnelle || 0).toLocaleString('fr-FR')} F
                        </span>
                      </div>
                      <div className="flex justify-between text-[10.5px] pt-0.5 border-t border-slate-200">
                        <span className="text-amber-950 font-black">Total à verser :</span>
                        <span className="font-mono font-black text-amber-900">
                          {Number(res.totalGeneral || 0).toLocaleString('fr-FR')} F
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {modalFiltreLivreurEtatOuverte && (
              <div className="fixed inset-0 bg-slate-950/75 flex items-center justify-center z-70 p-4">
                <div className="bg-white rounded-2xl shadow-2xl border border-emerald-400 w-full max-w-md max-h-[82vh] flex flex-col overflow-hidden text-slate-900">
                  <div className="flex justify-between items-center px-4 py-3 border-b border-slate-200 bg-emerald-50">
                    <div>
                      <h5 className="font-black text-xs uppercase text-emerald-950">
                        🛵 Filtrer par livreur
                      </h5>
                      <p className="text-[10px] text-slate-700 font-medium">
                        Sélectionnez un livreur ou affichez l’ensemble du challenge.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setModalFiltreLivreurEtatOuverte(false)}
                      className="bg-slate-200 hover:bg-slate-300 text-slate-900 font-black px-2.5 py-1 rounded-lg text-[10px] uppercase cursor-pointer"
                    >
                      ✕
                    </button>
                  </div>

                  <div className="p-3 border-b border-slate-200 bg-white">
                    <input
                      type="text"
                      autoFocus
                      value={rechercheFiltreLivreurEtat}
                      onChange={(e) => setRechercheFiltreLivreurEtat(e.target.value)}
                      placeholder="Rechercher un livreur..."
                      className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3 py-1.5 text-xs font-bold uppercase text-slate-900 outline-none focus:border-emerald-600"
                    />
                  </div>

                  <div className="p-3 overflow-y-auto space-y-1.5 flex-1 bg-white">
                    <button
                      type="button"
                      onClick={() => {
                        setFiltreLivreurEtat('TOUS');
                        setModalFiltreLivreurEtatOuverte(false);
                      }}
                      className={`w-full text-left px-3 py-2.5 rounded-xl border text-xs font-extrabold uppercase flex justify-between items-center cursor-pointer ${
                        filtreLivreurEtat === 'TOUS'
                          ? 'bg-emerald-700 text-white border-emerald-800'
                          : 'bg-slate-50 hover:bg-slate-100 text-slate-900 border-slate-200'
                      }`}
                    >
                      <span>Tous les livreurs ({etatChallengeCalcule.livreursDisponibles.length})</span>
                      {filtreLivreurEtat === 'TOUS' && <span>✓</span>}
                    </button>

                    {livreursEtatFiltresModale.length === 0 ? (
                      <div className="p-4 text-center text-slate-600 text-xs font-semibold">
                        Aucun livreur trouvé.
                      </div>
                    ) : (
                      livreursEtatFiltresModale.map((liv) => {
                        const actif = filtreLivreurEtat === liv;
                        const resumeLiv = etatChallengeCalcule.resumeParLivreur.find(
                          (r) => r.livreur === liv
                        );
                        return (
                          <button
                            key={liv}
                            type="button"
                            onClick={() => {
                              setFiltreLivreurEtat(liv);
                              setModalFiltreLivreurEtatOuverte(false);
                            }}
                            className={`w-full text-left px-3 py-2.5 rounded-xl border text-xs font-extrabold uppercase flex justify-between items-center gap-2 cursor-pointer ${
                              actif
                                ? 'bg-emerald-700 text-white border-emerald-800'
                                : 'bg-slate-50 hover:bg-slate-100 text-slate-900 border-slate-200'
                            }`}
                          >
                            <span className="truncate">🛵 {liv}</span>
                            <span className="flex items-center gap-2 shrink-0">
                              {resumeLiv && (
                                <span
                                  className={`font-mono text-[10px] ${
                                    actif ? 'text-emerald-100' : 'text-slate-700'
                                  }`}
                                >
                                  {Number(resumeLiv.totalGeneral || 0).toLocaleString('fr-FR')} F
                                </span>
                              )}
                              {actif && <span>✓</span>}
                            </span>
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODALE : SIMULATION */}
      {modalSimulationOuverte && (
        <div className="fixed inset-0 bg-slate-950/65 flex items-center justify-center z-50 p-3 sm:p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-amber-300 w-full max-w-2xl max-h-[90vh] overflow-y-auto p-4 sm:p-5 space-y-3.5 text-slate-900">
            <div className="flex justify-between items-center border-b border-amber-200 pb-2.5">
              <h4 className="font-black text-amber-950 uppercase text-xs sm:text-sm">
                📊 Simulateur de Rémunération & Primes [{moduleActuel}]
              </h4>
              <button
                type="button"
                onClick={() => setModalSimulationOuverte(false)}
                className="text-slate-700 hover:text-slate-950 font-black text-sm px-2 py-1 cursor-pointer"
              >
                ✖
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block font-bold mb-1 text-[9.5px] text-slate-700 uppercase">
                  Mode de Calcul Standard
                </label>
                <select
                  value={modeSimulation}
                  onChange={(e) => setModeSimulation(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 font-bold text-xs text-slate-900"
                >
                  <option value="INTERVALLES_JOUR">Grille d&apos;intervalles / Jour (F)</option>
                  <option value="POURCENTAGE">Pourcentage (%)</option>
                  <option value="MONTANT">Montant fixe par course (F)</option>
                </select>
              </div>
              <div>
                <label className="block font-bold mb-1 text-[9.5px] text-slate-700 uppercase">
                  Période de Simulation
                </label>
                <div className="flex items-center gap-1 bg-amber-50 border border-amber-300 rounded-lg p-1">
                  {['JOUR', 'SEMAINE', 'MOIS', 'PERSONNALISE'].map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setPeriodeSimulation(p)}
                      className={`flex-1 py-1 rounded font-black text-[9.5px] cursor-pointer ${
                        periodeSimulation === p ? 'bg-amber-600 text-white' : 'text-slate-800'
                      }`}
                    >
                      {p === 'PERSONNALISE' ? 'Perso' : p === 'SEMAINE' ? 'Sem. (7j)' : p === 'MOIS' ? 'Mois (26j)' : 'Jour'}
                    </button>
                  ))}
                </div>
              </div>
            </div>
            {periodeSimulation === 'PERSONNALISE' && (
              <div className="flex items-center gap-2 bg-slate-50 p-2 rounded-lg border text-xs">
                <span className="font-bold text-slate-800">Nombre de jours :</span>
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
              <div className="space-y-2.5 bg-emerald-50 border border-emerald-200 rounded-xl p-3">
                <div className="flex justify-between items-center gap-2">
                  <span className="font-black text-emerald-950 uppercase text-[10px]">
                    📐 Paliers Journaliers testés
                  </span>
                  <button
                    type="button"
                    onClick={() => ajouterIntervalleJournalier('SIM')}
                    className="bg-emerald-700 text-white font-black px-2.5 py-1 rounded text-[10px] cursor-pointer"
                  >
                    + Ajouter un intervalle
                  </button>
                </div>
                {intervallesSimForm.map((tranche, index) => (
                  <div
                    key={tranche.id}
                    className="grid grid-cols-12 gap-1.5 items-center bg-white p-1.5 rounded-lg border border-emerald-200 text-[10px]"
                  >
                    <div className="col-span-2 font-black text-slate-900">Palier {index + 1}</div>
                    <div className="col-span-3">
                      <input
                        type="number"
                        min="0"
                        value={tranche.min}
                        onFocus={(e) => e.target.select()}
                        onChange={(e) => modifierIntervalleJournalier(tranche.id, 'min', e.target.value, 'SIM')}
                        className="w-full border rounded px-1.5 py-1 font-bold text-slate-900"
                      />
                    </div>
                    <div className="col-span-3">
                      <input
                        type="number"
                        min="0"
                        placeholder="Illimité"
                        value={tranche.max}
                        onFocus={(e) => e.target.select()}
                        onChange={(e) => modifierIntervalleJournalier(tranche.id, 'max', e.target.value, 'SIM')}
                        className="w-full border rounded px-1.5 py-1 font-bold text-slate-900"
                      />
                    </div>
                    <div className="col-span-3">
                      <input
                        type="number"
                        min="0"
                        value={tranche.salaire_journalier}
                        onFocus={(e) => e.target.select()}
                        onChange={(e) =>
                          modifierIntervalleJournalier(tranche.id, 'salaire_journalier', e.target.value, 'SIM')
                        }
                        className="w-full border border-emerald-300 rounded px-1.5 py-1 font-black text-emerald-900"
                      />
                    </div>
                    <div className="col-span-1 text-right">
                      <button
                        type="button"
                        disabled={intervallesSimForm.length <= 1}
                        onClick={() => supprimerIntervalleJournalier(tranche.id, 'SIM')}
                        className="text-rose-700 font-black cursor-pointer"
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                ))}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                  <div>
                    <label className="block text-[9px] font-bold text-slate-800">Frais / Jour (F)</label>
                    <input
                      type="number"
                      min="0"
                      value={fraisJournalierTest}
                      onFocus={(e) => e.target.select()}
                      onChange={(e) => setFraisJournalierTest(e.target.value)}
                      className="w-full bg-white border border-amber-300 rounded-lg p-2 font-bold text-xs text-slate-900"
                    />
                  </div>
                  <div className="bg-white border rounded-lg p-2">
                    <span className="block text-[8.5px] text-slate-700 font-bold uppercase">Palier</span>
                    <span className="font-black text-xs text-emerald-800">
                      {resultatTrancheJour.eligible ? resultatTrancheJour.libellePalier : 'Hors grille'}
                    </span>
                  </div>
                  <div className="bg-amber-50 border border-amber-300 rounded-lg p-2 text-right">
                    <span className="block text-[8.5px] font-extrabold text-amber-950">Standard</span>
                    <span className="font-black text-emerald-800 text-sm">
                      {calculerSimulationCommission().toLocaleString()} F CFA
                    </span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 bg-amber-50 border border-amber-200 rounded-xl p-3">
                <div>
                  <label className="block text-[9px] font-bold text-slate-800">Valeur</label>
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
                  <label className="block text-[9px] font-bold text-slate-800">Frais Moyen</label>
                  <input
                    type="number"
                    value={fraisMoyen}
                    onFocus={(e) => e.target.select()}
                    onChange={(e) => setFraisMoyen(e.target.value)}
                    className="w-full bg-white border rounded-lg p-1.5 font-bold text-xs text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-[9px] font-bold text-slate-800">Volume</label>
                  <input
                    type="number"
                    value={volumeCourses}
                    onFocus={(e) => e.target.select()}
                    onChange={(e) => setVolumeCourses(e.target.value)}
                    className="w-full bg-white border rounded-lg p-1.5 font-bold text-xs text-slate-900"
                  />
                </div>
                <div className="bg-white border rounded-lg p-1.5 text-right">
                  <span className="block text-[8.5px] font-bold text-slate-800">Estimé</span>
                  <span className="font-black text-emerald-800 text-xs">
                    {calculerSimulationCommission().toLocaleString()} F CFA
                  </span>
                </div>
              </div>
            )}
            <div className="space-y-2 bg-purple-50 border border-purple-200 rounded-xl p-3">
              <div className="flex justify-between items-center gap-2">
                <span className="font-black text-purple-950 uppercase text-[10px]">
                  🌟 Primes Exceptionnelles sur Cumul Global
                </span>
                <button
                  type="button"
                  onClick={() => ajouterPrimeExceptionnelle('SIM')}
                  className="bg-purple-700 text-white font-black px-2.5 py-1 rounded text-[10px] cursor-pointer"
                >
                  + Ajouter une prime
                </button>
              </div>
              {primesSimForm.map((p, idx) => (
                <div
                  key={p.id}
                  className="grid grid-cols-12 gap-1.5 items-center bg-white p-1.5 rounded-lg border border-purple-200 text-[10px]"
                >
                  <div className="col-span-2 font-black text-purple-950">Prime {idx + 1}</div>
                  <div className="col-span-3">
                    <input
                      type="number"
                      min="0"
                      value={p.cumul_min}
                      onFocus={(e) => e.target.select()}
                      onChange={(e) => modifierPrimeExceptionnelle(p.id, 'cumul_min', e.target.value, 'SIM')}
                      className="w-full border rounded px-1.5 py-1 font-bold text-slate-900"
                    />
                  </div>
                  <div className="col-span-3">
                    <input
                      type="number"
                      min="0"
                      placeholder="Illimité"
                      value={p.cumul_max}
                      onFocus={(e) => e.target.select()}
                      onChange={(e) => modifierPrimeExceptionnelle(p.id, 'cumul_max', e.target.value, 'SIM')}
                      className="w-full border rounded px-1.5 py-1 font-bold text-slate-900"
                    />
                  </div>
                  <div className="col-span-3">
                    <input
                      type="number"
                      min="0"
                      value={p.prime}
                      onFocus={(e) => e.target.select()}
                      onChange={(e) => modifierPrimeExceptionnelle(p.id, 'prime', e.target.value, 'SIM')}
                      className="w-full border border-purple-300 rounded px-1.5 py-1 font-black text-purple-900"
                    />
                  </div>
                  <div className="col-span-1 text-right">
                    <button
                      type="button"
                      onClick={() => supprimerPrimeExceptionnelle(p.id, 'SIM')}
                      className="text-rose-700 font-black cursor-pointer"
                    >
                      ✕
                    </button>
                  </div>
                </div>
              ))}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                <div>
                  <label className="block text-[9px] font-bold text-slate-800">Cumul Global Testé (F)</label>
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
                  <span className="block text-[8.5px] font-extrabold text-purple-950">Prime Détectée</span>
                  <span className="font-black text-purple-800 text-sm">
                    +{resultatPrimeSimulation.prime.toLocaleString()} F CFA
                  </span>
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t">
              <button
                type="button"
                onClick={() => setModalSimulationOuverte(false)}
                className="px-4 py-2 rounded-xl bg-slate-200 text-slate-900 font-black text-xs uppercase cursor-pointer"
              >
                Fermer
              </button>
              {modalChallengeOuverte && peutEnregistrerFormulaire && (
                <button
                  type="button"
                  disabled={!aChangeSimulation}
                  onClick={appliquerSimulationAuChallenge}
                  className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:bg-slate-300 disabled:text-slate-600 disabled:cursor-not-allowed text-white font-black text-xs uppercase cursor-pointer transition"
                >
                  Appliquer au Challenge
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODALE : CRÉATION / ÉDITION CHALLENGE */}
      {modalChallengeOuverte && peutEnregistrerFormulaire && (
        <div className="fixed inset-0 bg-slate-950/65 flex items-center justify-center z-50 p-3 sm:p-4">
          <form
            onSubmit={enregistrerChallenge}
            className="bg-white border border-orange-500/50 p-4 sm:p-5 rounded-2xl space-y-3.5 shadow-2xl w-full max-w-3xl max-h-[92vh] overflow-y-auto text-slate-900"
          >
            <div className="flex justify-between items-center border-b pb-2">
              <h4 className="font-black text-orange-700 uppercase text-xs sm:text-sm">
                {challengeEnEdition ? '✏️ Édition du Challenge Commercial' : '➕ Nouveau Challenge Commercial'}
              </h4>
              <button
                type="button"
                disabled={enTrainDeSauvegarder}
                onClick={fermerModaleChallenge}
                className="text-slate-700 hover:text-slate-950 font-black text-sm px-2 py-1 cursor-pointer"
              >
                ✖
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block font-semibold mb-0.5 text-[9.5px] text-slate-700">
                  Nom du Challenge *
                </label>
                <input
                  type="text"
                  required
                  disabled={enTrainDeSauvegarder}
                  value={nouveauChallenge.nom_challenge}
                  onFocus={(e) => e.target.select()}
                  onChange={(e) =>
                    setNouveauChallenge({ ...nouveauChallenge, nom_challenge: e.target.value.toUpperCase() })
                  }
                  className="w-full bg-slate-50 border rounded-lg p-2 font-extrabold uppercase text-xs text-slate-900"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-center">
                <div>
                  <label className="block font-semibold mb-0.5 text-[9.5px] text-slate-700">
                    Mode de Rémunération Standard *
                  </label>
                  <select
                    value={nouveauChallenge.type_commission}
                    disabled={enTrainDeSauvegarder}
                    onChange={(e) =>
                      setNouveauChallenge({ ...nouveauChallenge, type_commission: e.target.value })
                    }
                    className="w-full bg-slate-50 border rounded-lg p-2 font-bold text-xs text-slate-900"
                  >
                    <option value="INTERVALLES_JOUR">Grille d&apos;intervalles / Jour (F)</option>
                    <option value="POURCENTAGE">Pourcentage (%)</option>
                    <option value="MONTANT">Montant fixe par course (F)</option>
                  </select>
                </div>

                {nouveauChallenge.type_commission === 'INTERVALLES_JOUR' ? (
                  <div>
                    <label className="block font-semibold mb-0.5 text-[9.5px] text-slate-700">
                      Plancher 1er Palier
                    </label>
                    <div className="w-full bg-slate-50 border rounded-lg p-2 font-mono font-bold text-xs text-slate-900">
                      Dès {Number(intervallesForm[0]?.min || 0).toLocaleString()} F / jour
                    </div>
                  </div>
                ) : (
                  <div>
                    <label className="block font-semibold mb-0.5 text-[9.5px] text-slate-700">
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
                      className="w-full bg-slate-50 border rounded-lg p-2 font-bold text-xs text-slate-900"
                    />
                  </div>
                )}

                <div>
                  <label className="block font-semibold mb-0.5 text-[9.5px] text-slate-700">
                    Application
                  </label>
                  <div className="w-full bg-emerald-50 border border-emerald-200 rounded-lg p-2 font-black text-[10px] text-emerald-900 truncate text-center">
                    🎯 {moduleActuel === 'LIVRAISON' ? 'Frais de livraison (jour + cumul)' : "Chiffre d'affaires"}
                  </div>
                </div>
              </div>

              {nouveauChallenge.type_commission === 'INTERVALLES_JOUR' && (
                <div className="bg-emerald-50 border border-emerald-300 rounded-xl p-3 space-y-2">
                  <div className="flex flex-wrap justify-between items-center gap-2">
                    <span className="font-extrabold text-emerald-950 uppercase text-[10px]">
                      📐 Grille des Intervalles Journaliers
                    </span>
                    <button
                      type="button"
                      disabled={enTrainDeSauvegarder}
                      onClick={() => ajouterIntervalleJournalier('FORM')}
                      className="bg-emerald-700 text-white font-black px-2.5 py-1.5 rounded-lg text-[10px] cursor-pointer"
                    >
                      + Ajouter un intervalle
                    </button>
                  </div>
                  {intervallesForm.map((tranche, index) => (
                    <div
                      key={tranche.id}
                      className="grid grid-cols-12 gap-1.5 items-center bg-white p-1.5 rounded-lg border border-emerald-200 text-[10px]"
                    >
                      <div className="col-span-2 font-black text-slate-900">Palier {index + 1}</div>
                      <div className="col-span-3">
                        <input
                          type="number"
                          min="0"
                          value={tranche.min}
                          onFocus={(e) => e.target.select()}
                          onChange={(e) => modifierIntervalleJournalier(tranche.id, 'min', e.target.value, 'FORM')}
                          className="w-full border rounded px-1.5 py-1 font-bold text-slate-900"
                        />
                      </div>
                      <div className="col-span-3">
                        <input
                          type="number"
                          min="0"
                          placeholder="Illimité"
                          value={tranche.max}
                          onFocus={(e) => e.target.select()}
                          onChange={(e) => modifierIntervalleJournalier(tranche.id, 'max', e.target.value, 'FORM')}
                          className="w-full border rounded px-1.5 py-1 font-bold text-slate-900"
                        />
                      </div>
                      <div className="col-span-3">
                        <input
                          type="number"
                          min="0"
                          value={tranche.salaire_journalier}
                          onFocus={(e) => e.target.select()}
                          onChange={(e) =>
                            modifierIntervalleJournalier(tranche.id, 'salaire_journalier', e.target.value, 'FORM')
                          }
                          className="w-full border border-emerald-300 rounded px-1.5 py-1 font-black text-emerald-900"
                        />
                      </div>
                      <div className="col-span-1 text-right">
                        <button
                          type="button"
                          disabled={intervallesForm.length <= 1}
                          onClick={() => supprimerIntervalleJournalier(tranche.id, 'FORM')}
                          className="text-rose-700 font-black cursor-pointer"
                        >
                          ✕
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="bg-purple-50 border border-purple-300 rounded-xl p-3 space-y-2">
                <div className="flex flex-wrap justify-between items-center gap-2">
                  <span className="font-extrabold text-purple-950 uppercase text-[10px]">
                    🌟 Primes Exceptionnelles sur Cumul Global
                  </span>
                  <button
                    type="button"
                    disabled={enTrainDeSauvegarder}
                    onClick={() => ajouterPrimeExceptionnelle('FORM')}
                    className="bg-purple-700 text-white font-black px-2.5 py-1.5 rounded-lg text-[10px] cursor-pointer"
                  >
                    + Ajouter une prime
                  </button>
                </div>
                {primesForm.map((primeItem, index) => (
                  <div
                    key={primeItem.id}
                    className="grid grid-cols-12 gap-1.5 items-center bg-white p-1.5 rounded-lg border border-purple-200 text-[10px]"
                  >
                    <div className="col-span-2 font-black text-purple-950">Prime {index + 1}</div>
                    <div className="col-span-3">
                      <input
                        type="number"
                        min="0"
                        value={primeItem.cumul_min}
                        onFocus={(e) => e.target.select()}
                        onChange={(e) =>
                          modifierPrimeExceptionnelle(primeItem.id, 'cumul_min', e.target.value, 'FORM')
                        }
                        className="w-full border rounded px-1.5 py-1 font-bold text-slate-900"
                      />
                    </div>
                    <div className="col-span-3">
                      <input
                        type="number"
                        min="0"
                        placeholder="Illimité"
                        value={primeItem.cumul_max}
                        onFocus={(e) => e.target.select()}
                        onChange={(e) =>
                          modifierPrimeExceptionnelle(primeItem.id, 'cumul_max', e.target.value, 'FORM')
                        }
                        className="w-full border rounded px-1.5 py-1 font-bold text-slate-900"
                      />
                    </div>
                    <div className="col-span-3">
                      <input
                        type="number"
                        min="0"
                        value={primeItem.prime}
                        onFocus={(e) => e.target.select()}
                        onChange={(e) =>
                          modifierPrimeExceptionnelle(primeItem.id, 'prime', e.target.value, 'FORM')
                        }
                        className="w-full border border-purple-300 rounded px-1.5 py-1 font-black text-purple-900"
                      />
                    </div>
                    <div className="col-span-1 text-right">
                      <button
                        type="button"
                        onClick={() => supprimerPrimeExceptionnelle(primeItem.id, 'FORM')}
                        className="text-rose-700 font-black cursor-pointer"
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-semibold mb-0.5 text-[9.5px] text-slate-700">
                    Date de Début * ({formaterDateAffichage(nouveauChallenge.date_debut)})
                  </label>
                  <input
                    type="date"
                    required
                    value={nouveauChallenge.date_debut}
                    onChange={(e) =>
                      setNouveauChallenge({ ...nouveauChallenge, date_debut: e.target.value })
                    }
                    className="w-full bg-slate-50 border rounded-lg p-2 font-bold text-xs text-slate-900"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-0.5 text-[9.5px] text-slate-700">
                    Date de Fin * ({formaterDateAffichage(nouveauChallenge.date_fin)})
                  </label>
                  <input
                    type="date"
                    required
                    value={nouveauChallenge.date_fin}
                    onChange={(e) =>
                      setNouveauChallenge({ ...nouveauChallenge, date_fin: e.target.value })
                    }
                    className="w-full bg-slate-50 border rounded-lg p-2 font-bold text-xs text-slate-900"
                  />
                </div>
              </div>

              <div className="space-y-2 pt-2 border-t">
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
                          estActifAffichage ? 'bg-orange-50 border-orange-400' : 'bg-white border-slate-200'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={nouveauChallenge.statuts_concernes.includes(statut)}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            setNouveauChallenge({
                              ...nouveauChallenge,
                              statuts_concernes: checked
                                ? [...nouveauChallenge.statuts_concernes, statut]
                                : nouveauChallenge.statuts_concernes.filter((s) => s !== statut),
                            });
                          }}
                        />
                        <span
                          onClick={() =>
                            setStatutSelectionnePourAffichage(estActifAffichage ? null : statut)
                          }
                          className="font-bold cursor-pointer text-slate-900"
                        >
                          {statut} ({nbPersonnesRole}) 👁️
                        </span>
                      </div>
                    );
                  })}
                </div>

                {statutSelectionnePourAffichage && (
                  <div className="bg-blue-50 border border-blue-200 rounded-xl p-3 space-y-2">
                    <div className="flex justify-between items-center text-[10px] font-black text-blue-950 uppercase">
                      <span>👥 {statutSelectionnePourAffichage} ({employesDuStatutClique.length})</span>
                      <button
                        type="button"
                        onClick={() => basculerSelectionTousEmployesDuRole(employesDuStatutClique)}
                        className="underline cursor-pointer"
                      >
                        Tout cocher / décocher
                      </button>
                    </div>
                  </div>
                )}

                <div className="max-h-36 overflow-y-auto bg-slate-50 border rounded-xl p-2 space-y-1">
                  {employesAffichablesSelection.map((emp, idx) => {
                    const empId = String(emp.id ?? `${obtenirNomEmploye(emp)}_${idx}`);
                    const isChecked = nouveauChallenge.employes_concernes.includes(empId);
                    return (
                      <label
                        key={empId}
                        className="flex items-center justify-between p-1.5 bg-white rounded-lg cursor-pointer border border-slate-200"
                      >
                        <span className="font-bold text-slate-900 uppercase">
                          {obtenirNomEmploye(emp)} ({obtenirRoleEmploye(emp) || 'N/A'})
                        </span>
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={(e) =>
                            setNouveauChallenge({
                              ...nouveauChallenge,
                              employes_concernes: e.target.checked
                                ? [...nouveauChallenge.employes_concernes, empId]
                                : nouveauChallenge.employes_concernes.filter((id) => id !== empId),
                            })
                          }
                        />
                      </label>
                    );
                  })}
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
                    className="bg-rose-600 hover:bg-rose-700 text-white font-bold px-3 py-1.5 rounded-lg text-xs cursor-pointer"
                  >
                    Supprimer
                  </button>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={enTrainDeSauvegarder}
                  onClick={fermerModaleChallenge}
                  className="bg-slate-200 hover:bg-slate-300 text-slate-900 font-bold px-3 py-1.5 rounded-lg text-xs cursor-pointer"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={enTrainDeSauvegarder || !aChangeChallenge}
                  className="bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-300 disabled:text-slate-600 disabled:cursor-not-allowed text-white font-bold px-4 py-1.5 rounded-lg text-xs cursor-pointer transition"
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

      {/* BANDEAU RÉSEAU */}
      <div
        className={`flex justify-between items-center px-3 py-1 rounded-lg text-[10px] font-bold ${
          isOnline
            ? 'bg-emerald-950 text-emerald-200 border border-emerald-800'
            : 'bg-rose-950 text-rose-200 border border-rose-800'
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
            className="bg-amber-600 text-white px-2 py-0.5 rounded font-black uppercase text-[9px] cursor-pointer"
          >
            🔄 ({pendingActionsCount})
          </button>
        )}
      </div>

      {/* EN-TÊTE & BOUTONS D'ACTION */}
      <div className="flex flex-wrap justify-between items-center gap-2 bg-white p-2 rounded-xl border border-slate-200">
        <div className="flex items-center gap-2">
          <h3 className="font-extrabold text-slate-900 uppercase text-xs">
            🏆 CHALLENGES COMMERCIAUX [{moduleActuel}] ({challengesAffiches.length} /{' '}
            {challengesFiltres.length})
          </h3>
          {roleNom && (
            <span className="text-[9px] bg-slate-100 text-slate-800 px-2 py-0.5 rounded-full font-bold border border-slate-200">
              Rôle : {roleNom}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 flex-wrap shrink-0">
          {(permissions.creation || permissions.modification) && (
            <button
              type="button"
              disabled={enTrainDeSauvegarder}
              onClick={() => ouvrirModaleAjustement(null, '')}
              className="px-3 py-1.5 rounded-lg font-bold text-[11px] bg-amber-600 hover:bg-amber-700 text-white cursor-pointer"
            >
              🎁 Gratification ({ajustementsLivreurs.length})
            </button>
          )}
          {permissions.lecture && (
            <button
              type="button"
              disabled={enTrainDeSauvegarder}
              onClick={() => setModalListeChallengesEnCours(true)}
              className="px-3 py-1.5 rounded-lg font-bold text-[11px] bg-emerald-700 hover:bg-emerald-800 text-white cursor-pointer"
            >
              📋 État actualisé ({challengesEnCours.length})
            </button>
          )}
          {permissions.creation && (
            <button
              type="button"
              disabled={enTrainDeSauvegarder}
              onClick={ouvrirModaleNouveauChallenge}
              className="px-3 py-1.5 rounded-lg font-bold text-[11px] bg-orange-600 hover:bg-orange-700 text-white cursor-pointer"
            >
              ＋ Nouveau Challenge
            </button>
          )}
        </div>
      </div>

      {!permissions.lecture ? (
        <div className="p-6 text-center bg-rose-50 border border-rose-200 rounded-xl space-y-1.5">
          <div className="font-black text-rose-800 uppercase text-xs">
            🔒 Accès refusé aux challenges commerciaux
          </div>
          <p className="text-slate-700 text-[11px] font-medium">
            Votre rôle ({roleNom || 'NON DÉFINI'}) ne dispose pas de l&apos;autorisation de lecture.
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
              className="w-full bg-white border rounded-lg px-2.5 py-1.5 text-xs outline-none text-slate-900 font-extrabold uppercase placeholder:text-slate-500"
            />
          </div>

          {chargement ? (
            <div className="p-4 text-center text-slate-700 font-semibold">Chargement...</div>
          ) : challengesAffiches.length === 0 ? (
            <div className="p-4 text-center text-slate-700 font-semibold bg-white border rounded-xl">
              Aucun challenge commercial enregistré.
            </div>
          ) : (
            <div className="space-y-2">
              <div className="overflow-x-auto border rounded-xl bg-white">
                <table className="w-full text-left text-xs table-fixed">
                  <thead className="bg-slate-100 text-slate-800 border-b uppercase text-[9px] font-extrabold select-none">
                    <tr>
                      <th
                        onClick={() => !enTrainDeSauvegarder && gererTri('nom_challenge')}
                        className="p-2 w-[30%] cursor-pointer hover:bg-slate-200 transition"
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
                  <tbody className="divide-y text-[10.5px] text-slate-900">
                    {challengesAffiches.map((item) => {
                      const tranchesItem = normaliserIntervalles(item.intervalles_journaliers);
                      const primesItem = normaliserPrimesExceptionnelles(item.primes_exceptionnelles);
                      return (
                        <tr
                          key={item.id}
                          onClick={() => {
                            if (enTrainDeSauvegarder) return;
                            if (permissions.modification) ouvrirEdition(item);
                            else ouvrirEtatChallengeActualise(item);
                          }}
                          className="hover:bg-orange-50 cursor-pointer transition select-none"
                        >
                          <td className="p-2 font-extrabold uppercase text-slate-900 truncate">
                            🏆 {item.nom_challenge}
                          </td>
                          <td className="p-2 font-mono text-[9.5px] text-slate-700 font-bold">
                            {formaterDateAffichage(item.date_debut)} au {formaterDateAffichage(item.date_fin)}
                          </td>
                          <td className="p-2 font-bold text-emerald-800">
                            <div>
                              {item.type_commission === 'INTERVALLES_JOUR'
                                ? `${tranchesItem.length} paliers / j`
                                : `${item.valeur_commission} ${item.type_commission === 'POURCENTAGE' ? '%' : 'F CFA'}`}
                            </div>
                            {primesItem.length > 0 && (
                              <div className="text-[9px] text-purple-800 font-extrabold">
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
                              className="bg-emerald-700 hover:bg-emerald-800 text-white px-2 py-0.5 rounded font-black text-[9px] cursor-pointer"
                            >
                              📋 État actualisé
                            </button>
                            <button
                              type="button"
                              onClick={() => ouvrirModaleSimulation(item)}
                              className="bg-sky-100 hover:bg-sky-200 text-sky-950 px-2 py-0.5 rounded font-black text-[9px] border border-sky-300 cursor-pointer"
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
                    className="bg-slate-200 hover:bg-slate-300 text-slate-900 font-extrabold px-4 py-2 rounded-xl text-xs w-full cursor-pointer"
                  >
                    📥 Charger 20 challenges de plus ({challengesFiltres.length - limiteChallenges} restants)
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